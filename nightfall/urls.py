from django.urls import path, include
from rest_framework.routers import DefaultRouter
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from ledger import views

router=DefaultRouter()
router.register('subscriptions',views.SubscriptionViewSet,basename='subscriptions')
router.register('payments',views.PaymentViewSet,basename='payments')
urlpatterns=[path('health/',views.health),path('api/auth/csrf/',views.csrf),path('api/auth/register/',views.register),
             path('api/auth/login/',views.sign_in),path('api/auth/logout/',views.sign_out),path('api/auth/me/',views.me),
             path('api/ledger/',views.ledger),path('api/subscriptions/parse',views.parse),path('api/',include(router.urls)),
             path('api/schema/',SpectacularAPIView.as_view(),name='schema'),path('api/docs/',SpectacularSwaggerView.as_view(url_name='schema'))]
