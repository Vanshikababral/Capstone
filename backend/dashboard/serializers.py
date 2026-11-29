# backend/dashboard/serializers.py
from rest_framework import serializers
from .models import Tender, ComplianceLog, ReviewItem


class SummaryStatSerializer(serializers.Serializer):
    """Matches the shape of SUMMARY_STATS in the frontend."""
    id = serializers.CharField()
    label = serializers.CharField()
    value = serializers.IntegerField()
    tone = serializers.CharField()
    Icon = serializers.CharField()          # name of the Lucide icon (e.g., "Layers")
    delta = serializers.CharField()
    deltaDir = serializers.CharField()
    hint = serializers.CharField()


class TenderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tender
        fields = ("tender_id", "title", "organization", "deadline", "bids", "status")


class ComplianceLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ComplianceLog
        fields = ("id", "log_type", "message", "detail", "tender", "timestamp")


class ReviewItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReviewItem
        fields = ("id", "tender", "vendor", "reason", "severity", "created_at")