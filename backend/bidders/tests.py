from django.test import TestCase
from rest_framework.test import APIClient


class PublicBidSubmissionTests(TestCase):
	def test_anonymous_bid_submission_requires_authentication(self):
		response = APIClient().post(
			"/api/bids/",
			{"tender": 1},
			format="json",
		)

		self.assertEqual(response.status_code, 401)
