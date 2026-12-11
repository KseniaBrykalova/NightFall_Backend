from rest_framework import serializers
from .models import Subscription, Payment

class PeriodSerializer(serializers.Serializer):
    count = serializers.IntegerField(min_value=1, max_value=3650, source='period_count')
    unit = serializers.ChoiceField(choices=['day','week','month','year'], source='period_unit')

class EmptyDate(serializers.DateField):
    def to_internal_value(self, data):
        return None if data == '' else super().to_internal_value(data)
    def to_representation(self, value):
        return super().to_representation(value) if value else ''

class SubscriptionSerializer(serializers.ModelSerializer):
    period = PeriodSerializer(source='*')
    date = EmptyDate(allow_null=True, required=False)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0.01, coerce_to_string=False)
    scheduledThrough = serializers.DateField(source='scheduled_through', read_only=True)
    class Meta:
        model = Subscription
        fields = ['id','name','category','amount','date','automatic','period','scheduledThrough']

class PaymentSerializer(serializers.ModelSerializer):
    date = EmptyDate(allow_null=True, required=False)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0.01, coerce_to_string=False)
    subscriptionId = serializers.UUIDField(source='subscription_id', read_only=True)
    class Meta:
        model = Payment
        fields = ['id','name','category','amount','date','automatic','paid','subscriptionId','generated','brand','mark']
        read_only_fields = ['generated','brand','mark']
