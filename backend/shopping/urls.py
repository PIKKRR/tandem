from rest_framework.routers import DefaultRouter

from shopping.views import (
    ShoppingItemViewSet,
    ShoppingListViewSet,
    SupermarketViewSet,
)

router = DefaultRouter()
router.register("supermarkets", SupermarketViewSet, basename="supermarket")
router.register("lists", ShoppingListViewSet, basename="shopping-list")
router.register("items", ShoppingItemViewSet, basename="shopping-item")

urlpatterns = router.urls
