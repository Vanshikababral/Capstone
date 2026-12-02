from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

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

    def test_public_registration_cannot_request_admin(self):
        response = self.client.post(
            reverse("register"),
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "email": "jane@example.com",
                "phone_number": "9999999999",
                "password": "Password123",
                "confirm_password": "Password123",
                "requested_role": "ADMIN",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("requested_role", response.data)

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
        self.assertTrue(self.bidder.is_profile_complete)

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
