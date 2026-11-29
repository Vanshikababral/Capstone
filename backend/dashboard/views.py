# backend/dashboard/views.py
from django.db.models import Sum
from rest_framework.response import Response
from rest_framework import generics, viewsets
from .models import Tender, ComplianceLog, ReviewItem
from .serializers import (
    SummaryStatSerializer,
    TenderSerializer,
    ComplianceLogSerializer,
    ReviewItemSerializer,
)


# ---- 1️⃣ Summary statistics -------------------------------------------------
class SummaryStatsView(generics.GenericAPIView):
    """Returns a list matching the front‑end SUMMARY_STATS constant."""
    serializer_class = SummaryStatSerializer

    def get(self, request, *args, **kwargs):
        data = [
            {
                "id": "total-tenders",
                "label": "Total Tenders",
                "value": Tender.objects.count(),
                "tone": "slate",
                "Icon": "Layers",
                "delta": "+4.2%",
                "deltaDir": "up",
                "hint": "Across all GeM categories",
            },
            {
                "id": "active-tenders",
                "label": "Active Tenders",
                "value": Tender.objects.filter(status="active").count(),
                "tone": "slate",
                "Icon": "FileText",
                "delta": "+2.1%",
                "deltaDir": "up",
                "hint": "Open for bid submission",
            },
            {
                "id": "total-bids",
                "label": "Total Bids",
                "value": Tender.objects.aggregate(total=models.Sum("bids"))["total"] or 0,
                "tone": "slate",
                "Icon": "FileText",
                "delta": "+8.7%",
                "deltaDir": "up",
                "hint": "Submitted this quarter",
            },
            {
                "id": "documents-processed",
                "label": "Documents Processed",
                "value": ComplianceLog.objects.count(),
                "tone": "slate",
                "Icon": "FileSearch",
                "delta": "+15.3%",
                "deltaDir": "up",
                "hint": "Parsed by AI engine",
            },
            {
                "id": "compliant-bids",
                "label": "Compliant Bids",
                "value": ReviewItem.objects.filter(severity="low").count(),
                "tone": "emerald",
                "Icon": "CheckCircle2",
                "delta": "+6.4%",
                "deltaDir": "up",
                "hint": "Auto‑cleared, no flags",
            },
            {
                "id": "non-compliant-bids",
                "label": "Non‑Compliant Bids",
                "value": ReviewItem.objects.filter(severity="high").count(),
                "tone": "red",
                "Icon": "XCircle",
                "delta": "-1.8%",
                "deltaDir": "down",
                "hint": "Failed mandatory clauses",
            },
            {
                "id": "requires-review",
                "label": "Requires Review",
                "value": ReviewItem.objects.filter(severity="medium").count(),
                "tone": "amber",
                "Icon": "AlertTriangle",
                "delta": "+12",
                "deltaDir": "up",
                "hint": "Awaiting human evaluation",
            },
        ]
        return Response(data)


# ---- 2️⃣ Compliance breakdown (pie/donut) -----------------------------------
class ComplianceBreakdownView(generics.GenericAPIView):
    """Returns {total, segments:[{key,label,count,tone}, …]}."""
    def get(self, request, *args, **kwargs):
        total = Tender.objects.count()
        compliant = Tender.objects.filter(status="active").count()
        review = Tender.objects.filter(status="review").count()
        non_compliant = Tender.objects.filter(status="non-compliant").count()
        data = {
            "total": total,
            "segments": [
                {"key": "compliant", "label": "Compliant", "count": compliant, "tone": "emerald"},
                {"key": "review", "label": "Requires Review", "count": review, "tone": "amber"},
                {"key": "non-compliant", "label": "Non‑Compliant", "count": non_compliant, "tone": "red"},
            ],
        }
        return Response(data)


# ---- 3️⃣ Tenders list --------------------------------------------------------
class RecentTenderViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Tender.objects.order_by("-deadline")[:10]
    serializer_class = TenderSerializer


# ---- 4️⃣ Activity log --------------------------------------------------------
class ActivityLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ComplianceLog.objects.order_by("-timestamp")[:10]
    serializer_class = ComplianceLogSerializer


# ---- 5️⃣ Review queue --------------------------------------------------------
class ReviewQueueViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ReviewItem.objects.filter(severity="high").order_by("-created_at")[:10]
    serializer_class = ReviewItemSerializer

# ---- 6️⃣ Reports --------------------------------------------------------

from rest_framework.views import APIView
from rest_framework.response import Response

class ReportsListView(APIView):
    """Return analytics and recent reports data from database records."""
    def get(self, request, *args, **kwargs):
        tenders_count = Tender.objects.count()
        total_bids = Tender.objects.aggregate(total=Sum("bids"))["total"] or 0
        docs_evaluated = ComplianceLog.objects.count()
        compliant_count = ReviewItem.objects.filter(severity="low").count()
        non_compliant_count = ReviewItem.objects.filter(severity="high").count()
        review_count = ReviewItem.objects.filter(severity="medium").count()
        total_reviews = ReviewItem.objects.count()

        compliance_score = (
            round((compliant_count / total_reviews) * 100) if total_reviews else 0
        )

        tender_performance = [
            {
                "id": t.tender_id,
                "title": t.title,
                "organization": t.organization,
                "bids": t.bids,
                "documents": ComplianceLog.objects.filter(tender=t).count(),
                "compliance": compliance_score,
                "flagged": ReviewItem.objects.filter(tender=t).count(),
                "status": t.status,
            }
            for t in Tender.objects.order_by("-deadline")[:10]
        ]

        data = {
            "baseKpis": {
                "tendersMonitored": tenders_count,
                "bidsProcessed": total_bids,
                "documentsEvaluated": docs_evaluated,
                "complianceScore": compliance_score,
                "compliantBids": compliant_count,
                "nonCompliantBids": non_compliant_count,
                "reviewRequired": review_count,
                "reviewResolutionRate": 100 if total_reviews == 0 else compliance_score,
            },
            "complianceDistribution": [
                {"key": "compliant", "label": "Compliant", "count": compliant_count, "tone": "emerald"},
                {"key": "non-compliant", "label": "Non-Compliant", "count": non_compliant_count, "tone": "red"},
                {"key": "review", "label": "Requires Review", "count": review_count, "tone": "amber"},
            ],
            "trendPeriods": [],
            "categoryMatrix": [],
            "tenderPerformance": tender_performance,
            "reviewMetrics": {
                "totalFlagged": total_reviews,
                "pending": review_count,
                "resolved": compliant_count,
                "escalated": non_compliant_count,
                "avgResolutionTime": "—",
                "highPriorityFlagged": non_compliant_count,
            },
            "recentReports": [],
        }
        return Response(data)