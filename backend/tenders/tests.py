from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import Tender


class PublicTenderAPITests(TestCase):
	def setUp(self):
		self.admin = get_user_model().objects.create_superuser(
			email="tender-admin@example.test",
			password="test-password",
			first_name="Tender",
			last_name="Admin",
		)
		self.client = APIClient()

	def create_tender(self, reference_number, status, published_at=None):
		return Tender.objects.create(
			title=f"{reference_number} solar supply",
			reference_number=reference_number,
			description="Solar equipment procurement",
			department="Energy Department",
			category="Energy",
			submission_deadline=timezone.now() + timezone.timedelta(days=10),
			status=status,
			published_at=published_at,
			created_by=self.admin,
		)

	def test_anonymous_list_only_returns_published_tenders(self):
		published = self.create_tender(
			"PUB-001",
			Tender.Status.PUBLISHED,
			timezone.now(),
		)
		self.create_tender("PUB-002", Tender.Status.PUBLISHED)
		self.create_tender("DRAFT-001", Tender.Status.DRAFT)
		self.create_tender(
			"CLOSED-001",
			Tender.Status.CLOSED,
			timezone.now(),
		)

		response = self.client.get(
			"/api/tenders/?search=solar&category=Energy&department=Energy%20Department"
		)

		self.assertEqual(response.status_code, 200)
		self.assertEqual([item["id"] for item in response.data], [published.id])
		self.assertNotIn("created_by_email", response.data[0])

	def test_anonymous_cannot_read_unpublished_tender_or_create_tender(self):
		draft = self.create_tender("DRAFT-002", Tender.Status.DRAFT)

		detail_response = self.client.get(f"/api/tenders/{draft.id}/")
		create_response = self.client.post("/api/tenders/", {}, format="json")

		self.assertEqual(detail_response.status_code, 404)
		self.assertEqual(create_response.status_code, 401)
