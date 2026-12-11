import re
import httpx
from django.contrib.auth import authenticate, login, logout, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction, IntegrityError
from django.middleware.csrf import get_token
from django.utils.timezone import localdate
from django.conf import settings
from rest_framework import viewsets
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, permission_classes, throttle_classes, action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from .models import Subscription, Payment
from .serializers import SubscriptionSerializer, PaymentSerializer
from .schedule import refresh

User = get_user_model()
class AuthThrottle(AnonRateThrottle):
    scope = 'auth'
class AIThrottle(UserRateThrottle):
    scope = 'ai'

def user_json(user):
    return {'id': user.id, 'login': user.username, 'email': user.email, 'name': user.first_name}

@api_view(['GET'])
@permission_classes([AllowAny])
def csrf(request):
    return Response({'csrfToken': get_token(request)})

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def register(request):
    SessionAuthentication().enforce_csrf(request)
    data = request.data
    username, email, password, name = [data.get(k, '') for k in ('login','email','password','name')]
    if not all(isinstance(x,str) for x in (username,email,password,name)):
        return Response({'detail':'Invalid fields'}, status=400)
    username, email, name = username.lower(), email.strip().lower(), name.strip()
    try:
        if not re.fullmatch(r'[!-~]{3,24}',username) or len(name)>50 or not re.fullmatch(r'(?=.*[A-Za-z])(?=.*\d)\S{8,72}',password):
            raise ValidationError('Invalid login, name or password')
        validate_email(email)
        validate_password(password)
    except ValidationError as exc:
        return Response({'detail':'; '.join(exc.messages)}, status=400)
    if User.objects.filter(email__iexact=email).exists():
        return Response({'detail':'Email already registered'}, status=409)
    try:
        with transaction.atomic():
            user=User.objects.create_user(username=username,email=email,password=password,first_name=name)
    except IntegrityError:
        return Response({'detail':'Login already registered'},status=409)
    login(request,user)
    return Response(user_json(user),status=201)

@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def sign_in(request):
    SessionAuthentication().enforce_csrf(request)
    username, password = request.data.get('login'), request.data.get('password')
    if not isinstance(username,str) or not isinstance(password,str):
        return Response({'detail':'Invalid credentials'},status=400)
    user=authenticate(request,username=username.lower(),password=password)
    if not user:
        return Response({'detail':'Invalid credentials'},status=401)
    login(request,user)
    request.session.set_expiry(1209600 if request.data.get('remember') is True else 0)
    return Response(user_json(user))

@api_view(['POST'])
def sign_out(request):
    logout(request)
    return Response(status=204)

@api_view(['GET'])
def me(request):
    return Response(user_json(request.user))

class SubscriptionViewSet(viewsets.ModelViewSet):
    serializer_class=SubscriptionSerializer
    def get_queryset(self):
        return Subscription.objects.filter(user=self.request.user).order_by('date','id')
    @transaction.atomic
    def perform_create(self,serializer):
        serializer.save(user=self.request.user)
        refresh(self.request.user)
    @transaction.atomic
    def perform_update(self,serializer):
        old=Subscription.objects.select_for_update().get(id=serializer.instance.id,user=self.request.user)
        new=serializer.save()
        pending=Payment.objects.filter(subscription=new,user=self.request.user,generated=True,paid=False,date__gte=localdate())
        if (old.date,old.period_count,old.period_unit)!=(new.date,new.period_count,new.period_unit):
            pending.delete()
            new.scheduled_through=None
            new.save(update_fields=['scheduled_through'])
        else:
            pending.update(name=new.name,category=new.category,amount=new.amount,automatic=new.automatic)
        refresh(self.request.user)
    @transaction.atomic
    def perform_destroy(self,instance):
        Payment.objects.filter(subscription=instance,user=self.request.user,generated=True,paid=False,date__gte=localdate()).delete()
        instance.delete()

class PaymentViewSet(viewsets.ModelViewSet):
    serializer_class=PaymentSerializer
    def get_queryset(self):
        return Payment.objects.filter(user=self.request.user).order_by('date','id')
    def perform_create(self,serializer):
        serializer.save(user=self.request.user,mark=serializer.validated_data['name'][:1].upper())
    @action(detail=True,methods=['post'],url_path='mark-paid')
    def mark_paid(self,request,pk=None):
        payment=self.get_object()
        payment.paid=True
        payment.save(update_fields=['paid'])
        return Response(self.get_serializer(payment).data)

@api_view(['GET'])
def ledger(request):
    refresh(request.user)
    return Response({'subscriptions':SubscriptionSerializer(Subscription.objects.filter(user=request.user),many=True).data,
                     'payments':PaymentSerializer(Payment.objects.filter(user=request.user),many=True).data},headers={'Cache-Control':'no-store'})

@api_view(['POST'])
@throttle_classes([AIThrottle])
def parse(request):
    text=request.data.get('text')
    if not isinstance(text,str) or not 1<=len(text.strip())<=1000:
        return Response({'error':{'code':'INVALID_TEXT','message':'Введите от 1 до 1000 символов.'}},status=400)
    try:
        result=httpx.post(settings.AI_ORIGIN+'/api/subscriptions/parse',json={'text':text},timeout=15)
        body=result.json()
        if not isinstance(body,dict):
            raise ValueError('Invalid AI response')
    except (httpx.HTTPError,ValueError):
        return Response({'error':{'code':'AI_UNAVAILABLE','message':'ИИ недоступен. Заполните поля вручную.'}},status=503)
    headers={'Retry-After':result.headers['Retry-After']} if 'Retry-After' in result.headers else {}
    return Response(body,status=result.status_code,headers=headers)

@api_view(['GET'])
@permission_classes([AllowAny])
def health(request):
    return Response({'status':'ok'})
