import uuid
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.core.validators

class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(name='Subscription', fields=[
            ('id',models.UUIDField(default=uuid.uuid4,editable=False,primary_key=True,serialize=False)),
            ('name',models.CharField(max_length=120)),('category',models.CharField(blank=True,max_length=80)),
            ('amount',models.DecimalField(decimal_places=2,max_digits=12,validators=[django.core.validators.MinValueValidator(Decimal('0.01'))])),
            ('date',models.DateField(blank=True,null=True)),('automatic',models.BooleanField(default=False)),
            ('period_count',models.PositiveIntegerField(default=1,validators=[django.core.validators.MinValueValidator(1)])),
            ('period_unit',models.CharField(choices=[('day','day'),('week','week'),('month','month'),('year','year')],max_length=5)),
            ('scheduled_through',models.DateField(blank=True,null=True)),
            ('user',models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,to=settings.AUTH_USER_MODEL))]),
        migrations.CreateModel(name='Payment', fields=[
            ('id',models.UUIDField(default=uuid.uuid4,editable=False,primary_key=True,serialize=False)),
            ('name',models.CharField(max_length=120)),('category',models.CharField(blank=True,max_length=80)),
            ('amount',models.DecimalField(decimal_places=2,max_digits=12,validators=[django.core.validators.MinValueValidator(Decimal('0.01'))])),
            ('date',models.DateField(blank=True,null=True)),('paid',models.BooleanField(default=False)),
            ('automatic',models.BooleanField(default=False)),('generated',models.BooleanField(default=False)),
            ('brand',models.CharField(default='custom',max_length=40)),('mark',models.CharField(blank=True,max_length=8)),
            ('subscription',models.ForeignKey(blank=True,null=True,on_delete=django.db.models.deletion.SET_NULL,to='ledger.subscription')),
            ('user',models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,to=settings.AUTH_USER_MODEL))]),
        migrations.AddConstraint(model_name='payment',constraint=models.UniqueConstraint(condition=models.Q(('generated',True)),fields=('subscription','date'),name='one_scheduled_payment_per_date')),
    ]
