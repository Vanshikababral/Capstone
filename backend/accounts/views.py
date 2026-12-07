
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.conf import settings
from django.db import IntegrityError
from django.http import FileResponse
from django.shortcuts import get_object_or_404

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from rest_framework_simplejwt.serializers import TokenRefreshSerializer

from .serializers import (
    BidderProfileSerializer,
    RegisterSerializer,
    CustomTokenObtainPairSerializer,
)
from .models import BidderProfile, BidderSupportingDocument

User = get_user_model()


def get_user_data(user):
    profile = getattr(user, "bidder_profile", None)
    return {
        "id": user.id,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone_number": user.phone_number,
        "role": user.role,
        "requested_role": user.requested_role,
        "role_request_status": user.role_request_status,
        "bidder_type": profile.bidder_type if profile else "",
        "is_profile_complete": bool(profile and profile.is_complete)
        if user.role == User.Role.BIDDER
        else user.is_profile_complete,
    }


def get_admin_user_data(user):
    data = get_user_data(user)
    data.update({
        "is_active": user.is_active,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "date_joined": user.date_joined.isoformat() if user.date_joined else None,
        "last_login": user.last_login.isoformat() if user.last_login else None,
    })
    return data


def is_admin(user):
    return user.is_authenticated and (
        user.is_superuser or user.role == User.Role.ADMIN
    )


# 1. USER REGISTRATION
@api_view(["POST"])
@permission_classes([AllowAny])
def signup_view(request):

    serializer = RegisterSerializer(data=request.data)

    if serializer.is_valid():
        try:
            user = serializer.save()
        except IntegrityError:
            return Response(
                {"email": ["An account with these details already exists."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            send_mail(
                "Welcome to BidSentinel",
                (
                    f"Hi {user.first_name},\n\n"
                    "Your bidder account has been created. Sign in to "
                    "complete your bidder profile before submitting bids.\n\n"
                    "Regards,\n"
                    "AI Tender Compliance Platform Team"
                ),
                settings.DEFAULT_FROM_EMAIL,
                [user.email],
                fail_silently=False,
            )

            email_message = "Welcome email sent successfully."

        except Exception:
            email_message = "Account created, but email could not be sent."

        return Response(
            {
                "message": "Account created. Sign in to complete your bidder profile.",
                "user": get_user_data(user),
                "email_status": email_message,
            },
            status=status.HTTP_201_CREATED,
        )

    return Response(
        serializer.errors,
        status=status.HTTP_400_BAD_REQUEST,
    )


# 2. USER LOGIN
@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):

    serializer = CustomTokenObtainPairSerializer(
        data=request.data
    )

    if serializer.is_valid():

        return Response(
            serializer.validated_data,
            status=status.HTTP_200_OK,
        )

    return Response(
        {"message": "Invalid email or password."},
        status=status.HTTP_401_UNAUTHORIZED,
    )


# 3. JWT TOKEN REFRESH
@api_view(["POST"])
@permission_classes([AllowAny])
def refresh_token_view(request):

    serializer = TokenRefreshSerializer(
        data=request.data
    )

    if serializer.is_valid():

        return Response(
            serializer.validated_data,
            status=status.HTTP_200_OK,
        )

    return Response(
        serializer.errors,
        status=status.HTTP_400_BAD_REQUEST,
    )


# 4. LOGGED-IN USER DETAILS
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me_view(request):

    return Response(
        get_user_data(request.user),
        status=status.HTTP_200_OK,
    )


# 5. USER PROFILE
@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def profile_view(request):

    user = request.user

    if request.method == "GET":

        return Response(
            get_user_data(user),
            status=status.HTTP_200_OK,
        )

    allowed_fields = [
        "first_name",
        "last_name",
        "phone_number",
    ]

    for field in allowed_fields:

        if field in request.data:

            value = request.data[field]

            if not isinstance(value, str) or not value.strip():

                return Response(
                    {field: "This field cannot be empty."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            setattr(user, field, value.strip())

    if user.role == User.Role.BIDDER:
        bidder_profile = getattr(user, "bidder_profile", None)
        user.is_profile_complete = bool(
            bidder_profile and bidder_profile.is_complete
        )
    else:
        user.is_profile_complete = bool(
            user.first_name.strip()
            and user.last_name.strip()
            and user.phone_number.strip()
        )

    user.save()

    return Response(
        {
            "message": "Profile updated successfully.",
            "user": get_user_data(user),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def bidder_profile_view(request):
    if request.user.role != User.Role.BIDDER:
        return Response(
            {"message": "Bidder profiles are available to bidder accounts."},
            status=status.HTTP_403_FORBIDDEN,
        )

    profile, _ = BidderProfile.objects.get_or_create(
        user=request.user,
        defaults={"bidder_type": ""},
    )
    if request.method == "GET":
        return Response(BidderProfileSerializer(profile).data)

    serializer = BidderProfileSerializer(
        profile,
        data=request.data,
        partial=True,
    )
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    profile = serializer.save()
    request.user.refresh_from_db(fields=["is_profile_complete"])
    return Response({
        "message": (
            "Profile complete. You can now submit bids."
            if profile.is_complete
            else "Progress saved. Your bidder profile is still incomplete."
        ),
        "profile": BidderProfileSerializer(profile).data,
        "is_profile_complete": profile.is_complete,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def bidder_business_document_view(request):
    if request.user.role != User.Role.BIDDER:
        return Response(status=status.HTTP_404_NOT_FOUND)
    profile = get_object_or_404(BidderProfile, user=request.user)
    if not profile.business_registration_document:
        return Response(status=status.HTTP_404_NOT_FOUND)

    file_handle = profile.business_registration_document.open("rb")
    return FileResponse(
        file_handle,
        as_attachment=True,
        filename=Path(profile.business_registration_document.name).name,
        content_type="application/octet-stream",
    )


@api_view(["GET", "DELETE"])
@permission_classes([IsAuthenticated])
def bidder_supporting_document_view(request, document_id):
    if request.user.role != User.Role.BIDDER:
        return Response(status=status.HTTP_404_NOT_FOUND)
    document = get_object_or_404(
        BidderSupportingDocument.objects.select_related("profile"),
        pk=document_id,
        profile__user=request.user,
    )
    if request.method == "DELETE":
        document.file.delete(save=False)
        document.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    file_handle = document.file.open("rb")
    return FileResponse(
        file_handle,
        as_attachment=True,
        filename=document.original_filename,
        content_type="application/octet-stream",
    )


# 6. ADMIN: VIEW ROLE REQUESTS
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def role_request_list_view(request):

    if not is_admin(request.user):

        return Response(
            {"error": "Only Admin can view role requests."},
            status=status.HTTP_403_FORBIDDEN,
        )

    users = User.objects.filter(
        role_request_status=User.RoleRequestStatus.PENDING,
        requested_role__gt="",
    ).order_by("date_joined")

    data = [
        get_user_data(user)
        for user in users
    ]

    return Response(
        {
            "total_pending_requests": len(data),
            "requests": data,
        },
        status=status.HTTP_200_OK,
    )


# 7. ADMIN: APPROVE OR REJECT ROLE REQUEST
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def role_request_decision_view(request, user_id):

    if not is_admin(request.user):

        return Response(
            {"error": "Only Admin can approve or reject role requests."},
            status=status.HTTP_403_FORBIDDEN,
        )

    target_user = User.objects.filter(
        id=user_id
    ).first()

    if target_user is None:

        return Response(
            {"error": "User not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if target_user.role_request_status != User.RoleRequestStatus.PENDING:

        return Response(
            {"error": "This role request has already been processed."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    decision = request.data.get("decision")

    if decision == "APPROVE":

        if not target_user.requested_role:
            return Response(
                {"error": "No requested role found."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target_user.requested_role == User.Role.ADMIN:
            return Response(
                {"error": "Admin role cannot be assigned through public registration."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_user.role = target_user.requested_role

        target_user.role_request_status = (
            User.RoleRequestStatus.APPROVED
        )

        message = "User role approved successfully."

    elif decision == "REJECT":

        target_user.role_request_status = (
            User.RoleRequestStatus.REJECTED
        )

        message = "User role request rejected."

    else:

        return Response(
            {"error": "Decision must be APPROVE or REJECT."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    target_user.save()

    return Response(
        {
            "message": message,
            "user": get_user_data(target_user),
        },
        status=status.HTTP_200_OK,
    )


# 8. ADMIN: LIST ALL USERS AND SUMMARY COUNTS
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def admin_user_list_view(request):

    if not is_admin(request.user):
        return Response(
            {"error": "Only Admin can view user accounts."},
            status=status.HTTP_403_FORBIDDEN,
        )

    users = list(User.objects.all().order_by("-date_joined"))
    pending_requests = sum(
        1
        for u in users
        if u.role_request_status == User.RoleRequestStatus.PENDING and u.requested_role
    )
    approved_requests = sum(
        1 for u in users if u.role_request_status == User.RoleRequestStatus.APPROVED
    )
    rejected_requests = sum(
        1 for u in users if u.role_request_status == User.RoleRequestStatus.REJECTED
    )
    active_users = sum(1 for u in users if u.is_active)

    return Response(
        {
            "summary": {
                "total_users": len(users),
                "active_users": active_users,
                "inactive_users": len(users) - active_users,
                "pending_requests": pending_requests,
                "approved_requests": approved_requests,
                "rejected_requests": rejected_requests,
                "admin_count": sum(
                    1 for u in users if u.is_superuser or u.role == User.Role.ADMIN
                ),
            },
            "users": [get_admin_user_data(u) for u in users],
        },
        status=status.HTTP_200_OK,
    )


# 9. ADMIN: UPDATE USER ROLE OR ACTIVE STATUS
@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def admin_user_update_view(request, user_id):

    if not is_admin(request.user):
        return Response(
            {"error": "Only Admin can update user access or roles."},
            status=status.HTTP_403_FORBIDDEN,
        )

    target_user = User.objects.filter(id=user_id).first()
    if target_user is None:
        return Response(
            {"error": "User not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    updated_fields = []

    if "role" in request.data:
        new_role = request.data.get("role")
        if new_role not in User.Role.values:
            return Response(
                {"error": f"Invalid role. Must be one of: {', '.join(User.Role.values)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_user.id == request.user.id and new_role != User.Role.ADMIN:
            return Response(
                {"error": "You cannot remove your own Admin role."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_user.role != new_role:
            target_user.role = new_role
            updated_fields.append("role")
        if target_user.role_request_status == User.RoleRequestStatus.PENDING:
            target_user.role_request_status = User.RoleRequestStatus.APPROVED
            updated_fields.append("role_request_status")

    if "is_active" in request.data:
        is_active = request.data.get("is_active")
        if not isinstance(is_active, bool):
            return Response(
                {"error": "is_active must be a boolean."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_user.id == request.user.id and not is_active:
            return Response(
                {"error": "You cannot deactivate your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_user.is_active != is_active:
            target_user.is_active = is_active
            updated_fields.append("is_active")

    if not updated_fields:
        return Response(
            {
                "message": "No changes applied.",
                "user": get_admin_user_data(target_user),
            },
            status=status.HTTP_200_OK,
        )

    target_user.save(update_fields=updated_fields)

    return Response(
        {
            "message": "User access updated successfully.",
            "user": get_admin_user_data(target_user),
        },
        status=status.HTTP_200_OK,
    )


# 10. CHANGE PASSWORD
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def change_password_view(request):
    user = request.user
    current_password = request.data.get("current_password") or ""
    new_password = request.data.get("new_password") or ""
    confirm_password = request.data.get("confirm_password") or ""

    if not current_password:
        return Response(
            {"error": "Current password is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not user.check_password(current_password):
        return Response(
            {"error": "Current password is incorrect."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not new_password:
        return Response(
            {"error": "New password is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if new_password != confirm_password:
        return Response(
            {"error": "New passwords do not match."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if current_password == new_password:
        return Response(
            {"error": "New password must be different from your current password."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        return Response(
            {"error": " ".join(exc.messages)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.set_password(new_password)
    user.save(update_fields=["password"])

    return Response(
        {"message": "Password updated successfully."},
        status=status.HTTP_200_OK,
    )


# 11. REAL-TIME NOTIFICATIONS FEED
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notifications_view(request):
    from bidders.models import Bid
    from compliance.models import ComplianceResult
    from documents.models import BidDocument
    from tenders.models import Tender

    user = request.user
    items = []

    if is_admin(user):
        pending_users = User.objects.filter(
            role_request_status=User.RoleRequestStatus.PENDING,
            requested_role__gt="",
        ).order_by("-date_joined")[:5]
        for pending in pending_users:
            full_name = f"{pending.first_name} {pending.last_name}".strip() or pending.email
            items.append({
                "id": f"role-req-{pending.id}",
                "tone": "amber",
                "title": "Pending role approval",
                "detail": f"{full_name} requested {pending.requested_role.replace('_', ' ').title()}",
                "timestamp": pending.date_joined.isoformat() if pending.date_joined else None,
                "to": "/super-admin",
            })

    is_staff_viewer = is_admin(user) or user.role in [
        User.Role.TENDER_MANAGER,
        User.Role.REVIEWER,
    ]

    if is_staff_viewer:
        compliance_qs = ComplianceResult.objects.select_related(
            "bid", "bid__tender", "requirement"
        ).order_by("-updated_at")[:6]
        doc_qs = BidDocument.objects.select_related(
            "bid", "bid__tender"
        ).order_by("-updated_at")[:4]
        tender_qs = Tender.objects.order_by("-updated_at")[:4]
    else:
        compliance_qs = ComplianceResult.objects.filter(
            bid__bidder=user
        ).select_related("bid", "bid__tender", "requirement").order_by("-updated_at")[:6]
        doc_qs = BidDocument.objects.filter(
            bid__bidder=user
        ).select_related("bid", "bid__tender").order_by("-updated_at")[:4]
        tender_qs = Tender.objects.filter(
            status=Tender.Status.PUBLISHED
        ).order_by("-updated_at")[:4]

        if user.role_request_status == User.RoleRequestStatus.APPROVED and user.requested_role:
            items.append({
                "id": f"role-status-{user.id}-{user.role_request_status}",
                "tone": "emerald",
                "title": "Role request approved",
                "detail": f"Your {user.role.replace('_', ' ').title()} access is active.",
                "timestamp": user.date_joined.isoformat() if user.date_joined else None,
                "to": "/profile",
            })

    for result in compliance_qs:
        tone = (
            "emerald"
            if result.status == ComplianceResult.Status.COMPLIANT
            else "red"
            if result.status in {ComplianceResult.Status.NON_COMPLIANT, ComplianceResult.Status.MISSING}
            else "amber"
        )
        items.append({
            "id": f"compliance-{result.id}-{result.updated_at.timestamp() if result.updated_at else 0}",
            "tone": tone,
            "title": f"{result.requirement.title} — {result.status.replace('_', ' ').title()}",
            "detail": f"{result.bid.tender.reference_number} · Bid #{result.bid_id}",
            "timestamp": result.updated_at.isoformat() if result.updated_at else None,
            "to": f"/compliance/{result.bid_id}",
        })

    for doc in doc_qs:
        tone = (
            "red"
            if doc.processing_status == BidDocument.ProcessingStatus.FAILED
            else "emerald"
            if doc.processing_status == BidDocument.ProcessingStatus.PROCESSED
            else "amber"
        )
        items.append({
            "id": f"doc-{doc.id}-{doc.processing_status}",
            "tone": tone,
            "title": f"Document {doc.processing_status.lower()}: {doc.title}",
            "detail": f"{doc.bid.tender.reference_number} · {doc.original_filename or 'Uploaded file'}",
            "timestamp": doc.updated_at.isoformat() if doc.updated_at else None,
            "to": f"/bids/{doc.bid_id}",
        })

    for tender in tender_qs:
        items.append({
            "id": f"tender-{tender.id}-{tender.status}",
            "tone": "emerald" if tender.status == Tender.Status.PUBLISHED else "amber",
            "title": f"Tender {tender.status.lower()}: {tender.reference_number}",
            "detail": tender.title,
            "timestamp": tender.updated_at.isoformat() if tender.updated_at else None,
            "to": f"/tenders/{tender.id}",
        })

    if is_staff_viewer:
        for bid in Bid.objects.select_related("tender", "bidder").order_by("-submitted_at")[:3]:
            items.append({
                "id": f"bid-{bid.id}-{bid.status}",
                "tone": "emerald",
                "title": f"Bid #{bid.id} {bid.status.replace('_', ' ').lower()}",
                "detail": f"{bid.tender.reference_number} · {bid.bidder.email}",
                "timestamp": bid.submitted_at.isoformat() if bid.submitted_at else None,
                "to": f"/bids/{bid.id}",
            })

    items.sort(key=lambda item: item.get("timestamp") or "", reverse=True)
    limited = items[:15]

    return Response(
        {
            "total": len(limited),
            "notifications": limited,
        },
        status=status.HTTP_200_OK,
    )


# 12. USER LOGOUT
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):

    return Response(
        {
            "message": (
                "Logout successful. Clear saved access and "
                "refresh tokens in the frontend."
            )
        },
        status=status.HTTP_200_OK,
    )
