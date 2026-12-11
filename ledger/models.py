import uuid
from django.conf import settings
from django.db import models
from django.core.validators import MinValueValidator
from decimal import Decimal

class Subscription(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=120)
    category = models.CharField(max_length=80, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    date = models.DateField(null=True, blank=True)
    automatic = models.BooleanField(default=False)
    period_count = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1)])
    period_unit = models.CharField(max_length=5, choices=[(x,x) for x in ('day','week','month','year')])
    scheduled_through = models.DateField(null=True, blank=True)

class Payment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    subscription = models.ForeignKey(Subscription, null=True, blank=True, on_delete=models.SET_NULL)
    name = models.CharField(max_length=120)
    category = models.CharField(max_length=80, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    date = models.DateField(null=True, blank=True)
    paid = models.BooleanField(default=False)
    automatic = models.BooleanField(default=False)
    generated = models.BooleanField(default=False)
    brand = models.CharField(max_length=40, default='custom')
    mark = models.CharField(max_length=8, blank=True)
    class Meta:
        constraints = [models.UniqueConstraint(fields=['subscription','date'], condition=models.Q(generated=True), name='one_scheduled_payment_per_date')]
