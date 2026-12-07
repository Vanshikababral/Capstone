from django.utils import timezone

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import IsAdminUserRole
from bidders.models import Bid
from compliance.models import ComplianceResult
from documents.models import BidDocument
from tenders.models import Tender


@api_view(["GET"])
@permission_classes([IsAdminUserRole])
def dashboard_summary(request):
	tenders = Tender.objects.all()
	bids = Bid.objects.all()
	documents = BidDocument.objects.all()
	results = ComplianceResult.objects.all()

	return Response({
		"total_tenders": tenders.count(),
		"active_tenders": tenders.filter(
			status=Tender.Status.PUBLISHED,
			submission_deadline__gte=timezone.now(),
		).count(),
		"total_bids": bids.count(),
		"documents_processed": documents.filter(
			processing_status=BidDocument.ProcessingStatus.PROCESSED,
		).count(),
		"compliant_bids": results.filter(
			status=ComplianceResult.Status.COMPLIANT,
		).values("bid_id").distinct().count(),
		"non_compliant_bids": results.filter(
			status=ComplianceResult.Status.NON_COMPLIANT,
		).values("bid_id").distinct().count(),
		"requires_review": results.filter(
			status=ComplianceResult.Status.NEEDS_REVIEW,
		).values("bid_id").distinct().count(),
	})
