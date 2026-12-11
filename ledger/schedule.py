from calendar import monthrange
from datetime import timedelta, date
from django.db import transaction
from django.utils.timezone import localdate
from .models import Subscription, Payment

def occurrence(anchor, count, unit, index):
    offset = count * index
    if unit in ('day', 'week'):
        return anchor + timedelta(days=offset * (7 if unit == 'week' else 1))
    month = anchor.year * 12 + anchor.month - 1 + offset * (12 if unit == 'year' else 1)
    year, m = divmod(month, 12)
    return date(year, m+1, min(anchor.day, monthrange(year,m+1)[1]))

@transaction.atomic
def refresh(user, today=None):
    today = today or localdate()
    Payment.objects.filter(user=user, automatic=True, paid=False, date__lte=today).update(paid=True)
    for sub in Subscription.objects.select_for_update().filter(user=user, date__isnull=False):
        if sub.scheduled_through and sub.scheduled_through > today:
            continue
        start = sub.scheduled_through or today
        if sub.period_unit in ('day','week'):
            idx = max(0, (start-sub.date).days // (sub.period_count * (7 if sub.period_unit == 'week' else 1)))
        else:
            months = (start.year-sub.date.year)*12 + start.month-sub.date.month
            idx = max(0, months // (sub.period_count * (12 if sub.period_unit == 'year' else 1)))
        for i in range(idx, idx+366):
            try:
                due = occurrence(sub.date, sub.period_count, sub.period_unit, i)
            except (ValueError, OverflowError):
                break
            if due < start or due == sub.scheduled_through:
                continue
            Payment.objects.get_or_create(subscription=sub, date=due, generated=True, defaults={
                'user': user, 'name': sub.name, 'category': sub.category, 'amount': sub.amount,
                'automatic': sub.automatic, 'paid': sub.automatic and due <= today,
                'mark': sub.name[:1].upper()})
            sub.scheduled_through = due
            if due > today:
                break
        sub.save(update_fields=['scheduled_through'])
