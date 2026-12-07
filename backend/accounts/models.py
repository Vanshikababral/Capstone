
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from pathlib import Path
from uuid import uuid4


def business_registration_upload_to(instance, filename):
    extension = Path(filename).suffix.lower()
    return f"private/bidder-profiles/{instance.user_id}/{uuid4().hex}{extension}"


def supporting_certificate_upload_to(instance, filename):
    extension = Path(filename).suffix.lower()
    return f"private/bidder-profiles/{instance.profile.user_id}/{uuid4().hex}{extension}"


class CustomUserManager(BaseUserManager):

    def create_user(self, email, password=None, **extra_fields):

        if not email:
            raise ValueError("Email address is required")

        email = self.normalize_email(email)

        user = self.model(
            email=email,
            **extra_fields
        )

        user.set_password(password)
        user.save(using=self._db)

        return user

    def create_superuser(self, email, password=None, **extra_fields):

        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("role", "ADMIN")
        extra_fields.setdefault("role_request_status", "APPROVED")
        extra_fields.setdefault("is_profile_complete", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True")

        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True")

        return self.create_user(
            email,
            password,
            **extra_fields
        )


class User(AbstractUser):

    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        TENDER_MANAGER = "TENDER_MANAGER", "Tender Manager"
        BIDDER = "BIDDER", "Bidder"
        REVIEWER = "REVIEWER", "Reviewer"

    class RoleRequestStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    username = None  # pyright: ignore[reportIncompatibleVariableOverride]

    email = models.EmailField(unique=True)

    phone_number = models.CharField(max_length=15)

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.BIDDER
    )

    requested_role = models.CharField(
        max_length=20,
        choices=Role.choices,
        blank=True,
        default=""
    )

    role_request_status = models.CharField(
        max_length=20,
        choices=RoleRequestStatus.choices,
        default=RoleRequestStatus.PENDING
    )

    is_profile_complete = models.BooleanField(
        default=False
    )

    USERNAME_FIELD = "email"

    REQUIRED_FIELDS = ["first_name", "last_name"]

    objects = CustomUserManager()

    def __str__(self):
        return f"{self.email} ({self.role})"


class BidderProfile(models.Model):
    class BidderType(models.TextChoices):
        INDIVIDUAL = "INDIVIDUAL", "Individual"
        ORGANIZATION = "ORGANIZATION", "Organization"

    class Constitution(models.TextChoices):
        PROPRIETORSHIP = "PROPRIETORSHIP", "Sole proprietorship"
        PARTNERSHIP = "PARTNERSHIP", "Partnership"
        LLP = "LLP", "Limited liability partnership"
        PRIVATE_LIMITED = "PRIVATE_LIMITED", "Private limited company"
        PUBLIC_LIMITED = "PUBLIC_LIMITED", "Public limited company"
        TRUST = "TRUST", "Trust"
        SOCIETY = "SOCIETY", "Society"
        OTHER = "OTHER", "Other"

    user = models.OneToOneField(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="bidder_profile",
    )
    bidder_type = models.CharField(
        max_length=20,
        choices=BidderType.choices,
        blank=True,
        default="",
    )
    legal_business_name = models.CharField(max_length=255, blank=True)
    business_constitution = models.CharField(
        max_length=30,
        choices=Constitution.choices,
        blank=True,
    )
    pan_number = models.CharField(max_length=10, blank=True)
    gst_registered = models.BooleanField(default=False)
    gstin = models.CharField(max_length=15, blank=True)
    registered_address = models.TextField(blank=True)
    authorized_representative = models.CharField(max_length=160, blank=True)
    representative_designation = models.CharField(max_length=120, blank=True)
    business_registration_document = models.FileField(
        upload_to=business_registration_upload_to,
        blank=True,
    )
    has_udyam_registration = models.BooleanField(default=False)
    udyam_number = models.CharField(max_length=19, blank=True)
    individual_profile_confirmed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def is_complete(self):
        basic_account_complete = bool(
            self.user.first_name.strip()
            and self.user.last_name.strip()
            and self.user.email.strip()
            and self.user.phone_number.strip()
        )
        if not basic_account_complete:
            return False

        if self.bidder_type == self.BidderType.INDIVIDUAL:
            return self.individual_profile_confirmed
        if self.bidder_type != self.BidderType.ORGANIZATION:
            return False

        required_business_details = all((
            self.legal_business_name.strip(),
            self.business_constitution,
            self.pan_number,
            self.registered_address.strip(),
            self.authorized_representative.strip(),
            self.representative_designation.strip(),
            self.business_registration_document,
        ))
        gst_details_complete = not self.gst_registered or bool(self.gstin)
        udyam_details_complete = (
            not self.has_udyam_registration or bool(self.udyam_number)
        )
        return bool(
            required_business_details
            and gst_details_complete
            and udyam_details_complete
        )

    def __str__(self):
        return f"{self.user.email} bidder profile"


class BidderSupportingDocument(models.Model):
    profile = models.ForeignKey(
        BidderProfile,
        on_delete=models.CASCADE,
        related_name="supporting_documents",
    )
    title = models.CharField(max_length=255)
    original_filename = models.CharField(max_length=255)
    file = models.FileField(upload_to=supporting_certificate_upload_to)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["uploaded_at", "id"]

    def __str__(self):
        return self.title
