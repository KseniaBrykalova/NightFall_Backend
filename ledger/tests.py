from datetime import date
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from unittest.mock import patch
from .schedule import occurrence

class LedgerTests(APITestCase):
    def setUp(self):
        self.user=get_user_model().objects.create_user('alice',password='StrongPassword123')
        self.other=get_user_model().objects.create_user('bob',password='StrongPassword123')
        self.client.force_authenticate(self.user)
    def test_crud_and_isolation(self):
        data={'name':'Music','category':'Music','amount':199.5,'date':'2026-12-31','automatic':False,'period':{'count':1,'unit':'month'}}
        response=self.client.post('/api/subscriptions/',data,format='json')
        self.assertEqual(response.status_code,201,response.data)
        key=response.data['id']
        self.assertEqual(self.client.get('/api/ledger/').status_code,200)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get('/api/subscriptions/').data,[])
        self.assertEqual(self.client.delete(f'/api/subscriptions/{key}/').status_code,404)
    def test_short_month(self):
        self.assertEqual(occurrence(date(2026,1,31),1,'month',1),date(2026,2,28))
        self.assertEqual(occurrence(date(2026,1,31),1,'month',2),date(2026,3,31))
    @patch('ledger.views.httpx.post')
    def test_ai_proxy(self,post):
        post.return_value.status_code=200
        post.return_value.headers={}
        post.return_value.json.return_value={'service':'Music','amountRub':100,'nextChargeDate':None,'period':None,'category':None}
        r=self.client.post('/api/subscriptions/parse',{'text':'Music 100'},format='json')
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.data['amountRub'],100)
