from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from requirements_engine.models import TenderRequirement
from tenders.models import Tender


class PublicRequirementAPITests(TestCase):
	def setUp(self):
		self.admin = get_user_model().objects.create_superuser(
			email="requirements-admin@example.test",
			password="test-password",
			first_name="Requirements",
			last_name="Admin",
		)
		self.client = APIClient()
		self.public_tender = self.create_tender(
			"PUBLIC-REQ-001",
			Tender.Status.PUBLISHED,
			timezone.now(),
		)
		self.draft_tender = self.create_tender(
			"DRAFT-REQ-001",
			Tender.Status.DRAFT,
		)
		self.public_requirement = self.create_requirement(
			self.public_tender,
			"Public PAN requirement",
		)
		self.draft_requirement = self.create_requirement(
			self.draft_tender,
			"Private PAN requirement",
		)

	def create_tender(self, reference_number, status, published_at=None):
		return Tender.objects.create(
			title=reference_number,
			reference_number=reference_number,
			description="Requirement API test tender",
			department="Test department",
			submission_deadline=timezone.now() + timezone.timedelta(days=10),
			status=status,
			published_at=published_at,
			created_by=self.admin,
		)

	@staticmethod
	def create_requirement(tender, title):
		return TenderRequirement.objects.create(
			tender=tender,
			title=title,
			description="Provide the required document",
			category=TenderRequirement.Category.ELIGIBILITY,
		)

	def test_anonymous_list_and_detail_are_scoped_to_public_tenders(self):
		list_response = self.client.get("/api/requirements/")
		public_detail = self.client.get(
			f"/api/requirements/{self.public_requirement.id}/"
		)
		draft_detail = self.client.get(
			f"/api/requirements/{self.draft_requirement.id}/"
		)

		self.assertEqual(
			[item["id"] for item in list_response.data],
			[self.public_requirement.id],
		)
		self.assertEqual(public_detail.status_code, 200)
		self.assertEqual(draft_detail.status_code, 404)

	def test_anonymous_cannot_create_requirements(self):
		response = self.client.post("/api/requirements/", {}, format="json")

		self.assertEqual(response.status_code, 401)
