# backend/dashboard/urls.py
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register(r"recent-tenders", views.RecentTenderViewSet, basename="recent-tenders")
router.register(r"activity", views.ActivityLogViewSet, basename="activity")
router.register(r"review-queue", views.ReviewQueueViewSet, basename="review-queue")

urlpatterns = [
    path("summary/", views.SummaryStatsView.as_view(), name="summary"),
    path("compliance/", views.ComplianceBreakdownView.as_view(), name="compliance"),
    path("reports/", views.ReportsListView.as_view(), name="reports"),
    path("", include(router.urls)),
]