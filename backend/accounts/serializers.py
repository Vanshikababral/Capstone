import re
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import BidderProfile, BidderSupportingDocument

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    confirm_password = serializers.CharField(write_only=True, required=True)
    bidder_type = serializers.ChoiceField(choices=BidderProfile.BidderType.choices)

    class Meta:
        model = User
        fields = [
            "first_name",
            "last_name",
            "email",
            "phone_number",
            "password",
            "confirm_password",
            "bidder_type",
        ]
        extra_kwargs = {
            "first_name": {"required": True},
            "last_name": {"required": True},
            "email": {"required": True},
            "phone_number": {"required": True},
            "password": {"write_only": True, "min_length": 8},
        }

    def validate_first_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("First name is required.")
        return value

    def validate_last_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Last name is required.")
        return value

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate_phone_number(self, value):
        value = re.sub(r"[\s()-]", "", value)
        if not re.fullmatch(r"\+?[0-9]{8,15}", value):
            raise serializers.ValidationError(
                "Enter a valid mobile number with 8 to 15 digits."
            )
        if User.objects.filter(phone_number=value).exists():
            raise serializers.ValidationError(
                "This mobile number is already associated with an account."
            )
        return value

    def validate(self, data):
        if data["password"] != data["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        candidate = User(
            email=data.get("email", ""),
            first_name=data.get("first_name", ""),
            last_name=data.get("last_name", ""),
        )
        try:
            validate_password(data["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({
                "password": list(exc.messages)
            }) from exc

        return data

    @transaction.atomic
    def create(self, validated_data):
        validated_data.pop("confirm_password")
        bidder_type = validated_data.pop("bidder_type")
        password = validated_data.pop("password")
        user = User.objects.create_user(
            password=password,
            role=User.Role.BIDDER,
            requested_role="",
            role_request_status=User.RoleRequestStatus.APPROVED,
            is_profile_complete=False,
            is_active=True,
            **validated_data,
        )
        BidderProfile.objects.create(user=user, bidder_type=bidder_type)
        return user


def validate_private_document(upload):
    allowed_extensions = {".pdf", ".jpg", ".jpeg", ".png"}
    extension = Path(upload.name).suffix.lower()
    if extension not in allowed_extensions:
        raise serializers.ValidationError(
            "Upload a PDF, JPG, JPEG, or PNG document."
        )
    if upload.size > 10 * 1024 * 1024:
        raise serializers.ValidationError("Each document must be 10 MB or smaller.")
    return upload


class BidderProfileSerializer(serializers.ModelSerializer):
    bidder_type = serializers.ChoiceField(
        choices=BidderProfile.BidderType.choices,
        required=False,
    )
    business_registration_document = serializers.FileField(
        required=False,
        write_only=True,
        validators=[validate_private_document],
    )
    supporting_certificates = serializers.ListField(
        child=serializers.FileField(validators=[validate_private_document]),
        required=False,
        write_only=True,
        max_length=5,
    )
    complete = serializers.BooleanField(write_only=True, required=False)
    confirm_individual_profile = serializers.BooleanField(
        write_only=True,
        required=False,
    )
    profile_complete = serializers.SerializerMethodField()
    business_registration_filename = serializers.SerializerMethodField()
    supporting_documents = serializers.SerializerMethodField()
    pan_gstin_verified = serializers.SerializerMethodField()

    class Meta:
        model = BidderProfile
        fields = [
            "bidder_type",
            "legal_business_name",
            "business_constitution",
            "pan_number",
            "gst_registered",
            "gstin",
            "registered_address",
            "authorized_representative",
            "representative_designation",
            "business_registration_document",
            "business_registration_filename",
            "supporting_certificates",
            "supporting_documents",
            "has_udyam_registration",
            "udyam_number",
            "confirm_individual_profile",
            "complete",
            "profile_complete",
            "pan_gstin_verified",
            "updated_at",
        ]
        read_only_fields = [
            "business_registration_filename",
            "supporting_documents",
            "profile_complete",
            "pan_gstin_verified",
            "updated_at",
        ]

    def get_fields(self):
        fields = super().get_fields()
        if self.instance and self.instance.bidder_type:
            fields["bidder_type"].read_only = True
        return fields

    def get_profile_complete(self, profile):
        return profile.is_complete

    def get_business_registration_filename(self, profile):
        if not profile.business_registration_document:
            return ""
        return Path(profile.business_registration_document.name).name

    def get_supporting_documents(self, profile):
        return [
            {
                "id": document.id,
                "filename": document.original_filename,
                "uploaded_at": document.uploaded_at,
            }
            for document in profile.supporting_documents.all()
        ]

    def get_pan_gstin_verified(self, profile):
        return False

    def validate_pan_number(self, value):
        value = value.strip().upper()
        if value and not re.fullmatch(r"[A-Z]{5}[0-9]{4}[A-Z]", value):
            raise serializers.ValidationError("Enter a valid PAN format.")
        return value

    def validate_gstin(self, value):
        value = value.strip().upper()
        pattern = r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]"
        if value and not re.fullmatch(pattern, value):
            raise serializers.ValidationError("Enter a valid GSTIN format.")
        return value

    def validate_udyam_number(self, value):
        value = value.strip().upper()
        if value and not re.fullmatch(r"UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}", value):
            raise serializers.ValidationError("Enter a valid Udyam registration number.")
        return value

    def validate(self, attrs):
        profile = self.instance
        bidder_type = attrs.get("bidder_type", profile.bidder_type)
        if not bidder_type and attrs.get("complete"):
            raise serializers.ValidationError({
                "bidder_type": "Choose Individual or Organization to continue."
            })

        if bidder_type == BidderProfile.BidderType.INDIVIDUAL:
            organization_fields = {
                "legal_business_name",
                "business_constitution",
                "pan_number",
                "gst_registered",
                "gstin",
                "registered_address",
                "authorized_representative",
                "representative_designation",
                "business_registration_document",
                "supporting_certificates",
                "has_udyam_registration",
                "udyam_number",
            }
            if organization_fields.intersection(attrs):
                raise serializers.ValidationError(
                    "Business details are not collected for individual bidders."
                )

        if attrs.get("complete"):
            if bidder_type == BidderProfile.BidderType.INDIVIDUAL:
                if not attrs.get("confirm_individual_profile"):
                    raise serializers.ValidationError({
                        "confirm_individual_profile": (
                            "Confirm your individual bidder profile to complete registration."
                        )
                    })
            else:
                current = {
                    field: attrs.get(field, getattr(profile, field))
                    for field in (
                        "legal_business_name",
                        "business_constitution",
                        "pan_number",
                        "gst_registered",
                        "gstin",
                        "registered_address",
                        "authorized_representative",
                        "representative_designation",
                        "has_udyam_registration",
                        "udyam_number",
                    )
                }
                has_registration_document = bool(
                    attrs.get("business_registration_document")
                    or profile.business_registration_document
                )
                missing = []
                required = {
                    "legal_business_name": "Legal business name",
                    "business_constitution": "Business constitution",
                    "pan_number": "PAN",
                    "registered_address": "Registered address",
                    "authorized_representative": "Authorized representative",
                    "representative_designation": "Representative designation",
                }
                missing.extend(
                    label for field, label in required.items()
                    if not str(current[field]).strip()
                )
                if not has_registration_document:
                    missing.append("Business registration document")
                if current["gst_registered"] and not current["gstin"]:
                    missing.append("GSTIN")
                if current["has_udyam_registration"] and not current["udyam_number"]:
                    missing.append("Udyam number")
                if missing:
                    raise serializers.ValidationError({
                        "complete": "Complete these fields: " + ", ".join(missing) + "."
                    })

        return attrs

    @transaction.atomic
    def update(self, instance, validated_data):
        complete = validated_data.pop("complete", False)
        confirm_individual = validated_data.pop(
            "confirm_individual_profile",
            False,
        )
        supporting_files = validated_data.pop("supporting_certificates", [])
        replacement_document = validated_data.pop(
            "business_registration_document",
            None,
        )
        previous_document = instance.business_registration_document
        bidder_type = validated_data.pop("bidder_type", "")
        if bidder_type:
            instance.bidder_type = bidder_type

        if instance.bidder_type == BidderProfile.BidderType.INDIVIDUAL:
            instance.individual_profile_confirmed = (
                instance.individual_profile_confirmed or confirm_individual
            )
        elif validated_data.get("gst_registered") is False:
            validated_data["gstin"] = ""
        if validated_data.get("has_udyam_registration") is False:
            validated_data["udyam_number"] = ""

        for field, value in validated_data.items():
            setattr(instance, field, value)
        if replacement_document:
            instance.business_registration_document = replacement_document
        instance.save()

        if replacement_document and previous_document:
            previous_document.delete(save=False)
        for upload in supporting_files:
            BidderSupportingDocument.objects.create(
                profile=instance,
                title=Path(upload.name).stem[:255],
                original_filename=Path(upload.name).name[:255],
                file=upload,
            )

        instance.user.is_profile_complete = instance.is_complete
        instance.user.save(update_fields=["is_profile_complete"])
        return instance


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = {
            "id": self.user.id,
            "email": self.user.email,
            "first_name": self.user.first_name,
            "last_name": self.user.last_name,
            "phone_number": self.user.phone_number,
            "role": self.user.role,
            "requested_role": self.user.requested_role,
            "role_request_status": self.user.role_request_status,
            "is_profile_complete": self.user.is_profile_complete,
        }
        return data
