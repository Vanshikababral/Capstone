# backend/dashboard/models.py
from django.db import models

class Tender(models.Model):
    tender_id = models.CharField(max_length=30, unique=True)
    title = models.CharField(max_length=200)
    organization = models.CharField(max_length=200)
    deadline = models.DateField()
    bids = models.PositiveIntegerField(default=0)
    # status choices match the UI expectations
    STATUS_CHOICES = [
        ("active", "Active"),
        ("review", "Requires Review"),
        ("closed", "Closed"),
        ("non-compliant", "Non-Compliant"),
    ]
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default="active")

    def __str__(self):
        return f"{self.tender_id} - {self.title}"


class ComplianceLog(models.Model):
    LOG_TYPE_CHOICES = [
        ("parsed", "Parsed"),
        ("flagged", "Flagged"),
        ("scored", "Scored"),
    ]
    log_type = models.CharField(max_length=10, choices=LOG_TYPE_CHOICES)
    message = models.CharField(max_length=200)
    detail = models.TextField()
    tender = models.ForeignKey(Tender, on_delete=models.CASCADE, related_name="logs")
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-timestamp"]   # newest first

    def __str__(self):
        return f"{self.log_type.title()} - {self.tender.tender_id}"


class ReviewItem(models.Model):
    SEVERITY_CHOICES = [
        ("high", "High"),
        ("medium", "Medium"),
        ("low", "Low"),
    ]
    tender = models.ForeignKey(Tender, on_delete=models.CASCADE, related_name="reviews")
    vendor = models.CharField(max_length=200)
    reason = models.CharField(max_length=200)
    severity = models.CharField(max_length=10, choices=SEVERITY_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.vendor} - {self.tender.tender_id}"