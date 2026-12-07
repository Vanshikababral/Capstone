from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from tempfile import TemporaryDirectory

from .models import BidderProfile, BidderSupportingDocument

User = get_user_model()


class SuperAdminAccessTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            email="superadmin@example.com",
            password="AdminPassword123",
            first_name="Super",
            last_name="Admin",
        )
        self.bidder = User.objects.create_user(
            email="bidder@example.com",
            password="BidderPassword123",
            first_name="Test",
            last_name="Bidder",
            phone_number="9876543210",
            role=User.Role.BIDDER,
            requested_role=User.Role.REVIEWER,
            role_request_status=User.RoleRequestStatus.PENDING,
        )

    def test_create_superuser_defaults(self):
        self.assertEqual(self.admin.role, User.Role.ADMIN)
        self.assertEqual(self.admin.role_request_status, User.RoleRequestStatus.APPROVED)
        self.assertTrue(self.admin.is_staff)
        self.assertTrue(self.admin.is_superuser)
        self.assertTrue(self.admin.is_active)

    def test_public_registration_creates_bidder_without_approval_request(self):
        response = self.client.post(
            reverse("register"),
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "email": "jane@example.com",
                "phone_number": "9999999999",
                "password": "UniqueSecurePassword!42",
                "confirm_password": "UniqueSecurePassword!42",
                "bidder_type": "INDIVIDUAL",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(email="jane@example.com")
        self.assertEqual(user.role, User.Role.BIDDER)
        self.assertEqual(user.requested_role, "")
        self.assertEqual(user.role_request_status, User.RoleRequestStatus.APPROVED)
        self.assertFalse(user.is_profile_complete)
        self.assertEqual(
            user.bidder_profile.bidder_type,
            BidderProfile.BidderType.INDIVIDUAL,
        )

    def test_registration_rejects_duplicate_email_and_mobile(self):
        payload = {
            "first_name": "Jane",
            "last_name": "Doe",
            "email": "jane@example.com",
            "phone_number": "9999999999",
            "password": "UniqueSecurePassword!42",
            "confirm_password": "UniqueSecurePassword!42",
            "bidder_type": "INDIVIDUAL",
        }
        self.assertEqual(
            self.client.post(reverse("register"), payload, format="json").status_code,
            status.HTTP_201_CREATED,
        )

        duplicate_email = {**payload, "email": "JANE@example.com", "phone_number": "8888888888"}
        duplicate_phone = {**payload, "email": "other@example.com"}
        self.assertEqual(
            self.client.post(reverse("register"), duplicate_email, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertIn(
            "phone_number",
            self.client.post(reverse("register"), duplicate_phone, format="json").data,
        )

    def test_bidder_profile_can_save_progress_and_resume(self):
        profile = self.bidder_profile("ORGANIZATION")
        self.client.force_authenticate(user=self.bidder)

        save_response = self.client.patch(
            reverse("bidder-profile"),
            {"legal_business_name": "Northstar Supplies"},
            format="json",
        )
        resume_response = self.client.get(reverse("bidder-profile"))

        self.assertEqual(save_response.status_code, status.HTTP_200_OK)
        self.assertFalse(save_response.data["is_profile_complete"])
        self.assertEqual(resume_response.data["legal_business_name"], "Northstar Supplies")
        self.assertFalse(resume_response.data["pan_gstin_verified"])
        self.assertFalse(profile.is_complete)

    def test_organization_completion_validates_sensitive_formats_and_documents(self):
        profile = self.bidder_profile("ORGANIZATION")
        self.client.force_authenticate(user=self.bidder)
        payload = {
            "complete": "true",
            "legal_business_name": "Northstar Supplies Pvt Ltd",
            "business_constitution": "PRIVATE_LIMITED",
            "pan_number": "ABCDE1234F",
            "gst_registered": "true",
            "gstin": "29ABCDE1234F1Z5",
            "registered_address": "10 Procurement Road, Bengaluru",
            "authorized_representative": "Asha Rao",
            "representative_designation": "Director",
            "business_registration_document": SimpleUploadedFile(
                "registration.pdf",
                b"%PDF-1.4 private registration",
                content_type="application/pdf",
            ),
            "supporting_certificates": [
                SimpleUploadedFile(
                    "quality-certificate.pdf",
                    b"%PDF-1.4 private support",
                    content_type="application/pdf",
                )
            ],
        }

        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                response = self.client.patch(
                    reverse("bidder-profile"),
                    payload,
                    format="multipart",
                )
                download = self.client.get(reverse("bidder-business-document"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_profile_complete"])
        self.assertFalse(response.data["profile"]["pan_gstin_verified"])
        self.assertNotIn("business_registration_document", response.data["profile"])
        self.assertTrue(response.data["profile"]["business_registration_filename"])
        self.assertEqual(len(response.data["profile"]["supporting_documents"]), 1)
        self.assertEqual(download.status_code, status.HTTP_200_OK)
        self.bidder.refresh_from_db()
        self.assertTrue(self.bidder.is_profile_complete)

    def test_individual_profile_completion_does_not_collect_organization_fields(self):
        self.bidder_profile("INDIVIDUAL")
        self.client.force_authenticate(user=self.bidder)

        response = self.client.patch(
            reverse("bidder-profile"),
            {"complete": True, "confirm_individual_profile": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_profile_complete"])
        self.assertEqual(response.data["profile"]["pan_number"], "")

    def bidder_profile(self, bidder_type):
        self.bidder.role = User.Role.BIDDER
        self.bidder.save(update_fields=["role"])
        return BidderProfile.objects.create(
            user=self.bidder,
            bidder_type=bidder_type,
        )

    def test_non_admin_forbidden_from_admin_endpoints(self):
        self.client.force_authenticate(user=self.bidder)
        for url in [
            reverse("role-request-list"),
            reverse("role-request-decision", args=[self.bidder.id]),
            reverse("admin-user-list"),
            reverse("admin-user-update", args=[self.bidder.id]),
        ]:
            method = self.client.get if url in (reverse("role-request-list"), reverse("admin-user-list")) else (
                self.client.patch if "users" in url else self.client.post
            )
            res = method(url, {}, format="json")
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_list_users_and_approve_role_request(self):
        self.client.force_authenticate(user=self.admin)

        list_res = self.client.get(reverse("admin-user-list"))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["summary"]["total_users"], 2)
        self.assertEqual(list_res.data["summary"]["pending_requests"], 1)

        approve_res = self.client.post(
            reverse("role-request-decision", args=[self.bidder.id]),
            {"decision": "APPROVE"},
            format="json",
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.bidder.refresh_from_db()
        self.assertEqual(self.bidder.role, User.Role.REVIEWER)
        self.assertEqual(self.bidder.role_request_status, User.RoleRequestStatus.APPROVED)

    def test_admin_can_update_user_role_and_active_status(self):
        self.client.force_authenticate(user=self.admin)

        update_res = self.client.patch(
            reverse("admin-user-update", args=[self.bidder.id]),
            {"role": User.Role.TENDER_MANAGER, "is_active": False},
            format="json",
        )
        self.assertEqual(update_res.status_code, status.HTTP_200_OK)
        self.bidder.refresh_from_db()
        self.assertEqual(self.bidder.role, User.Role.TENDER_MANAGER)
        self.assertEqual(self.bidder.role_request_status, User.RoleRequestStatus.APPROVED)
        self.assertFalse(self.bidder.is_active)

        # Inactive user cannot log in
        self.client.force_authenticate(user=None)
        login_res = self.client.post(
            reverse("login"),
            {"email": self.bidder.email, "password": "BidderPassword123"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_cannot_demote_or_deactivate_self(self):
        self.client.force_authenticate(user=self.admin)

        role_res = self.client.patch(
            reverse("admin-user-update", args=[self.admin.id]),
            {"role": User.Role.BIDDER},
            format="json",
        )
        self.assertEqual(role_res.status_code, status.HTTP_400_BAD_REQUEST)

        active_res = self.client.patch(
            reverse("admin-user-update", args=[self.admin.id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(active_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_profile_update_and_change_password(self):
        self.client.force_authenticate(user=self.bidder)

        profile_res = self.client.patch(
            reverse("profile"),
            {"first_name": "Updated", "last_name": "Name", "phone_number": "9123456789"},
            format="json",
        )
        self.assertEqual(profile_res.status_code, status.HTTP_200_OK)
        self.bidder.refresh_from_db()
        self.assertEqual(self.bidder.first_name, "Updated")
        self.assertFalse(self.bidder.is_profile_complete)

        bad_pw = self.client.post(
            reverse("change-password"),
            {
                "current_password": "WrongPassword",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(bad_pw.status_code, status.HTTP_400_BAD_REQUEST)

        good_pw = self.client.post(
            reverse("change-password"),
            {
                "current_password": "BidderPassword123",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(good_pw.status_code, status.HTTP_200_OK)
        self.bidder.refresh_from_db()
        self.assertTrue(self.bidder.check_password("NewStrongPassword123!"))

    def test_notifications_feed_scopes_by_role(self):
        self.client.force_authenticate(user=self.admin)
        admin_res = self.client.get(reverse("notifications"))
        self.assertEqual(admin_res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            any(item["id"] == f"role-req-{self.bidder.id}" for item in admin_res.data["notifications"])
        )

        self.client.force_authenticate(user=self.bidder)
        bidder_res = self.client.get(reverse("notifications"))
        self.assertEqual(bidder_res.status_code, status.HTTP_200_OK)
        self.assertFalse(
            any(item["id"].startswith("role-req-") for item in bidder_res.data["notifications"])
        )
