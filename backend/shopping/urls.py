from rest_framework.routers import DefaultRouter

from shopping.views import (
    ShoppingItemViewSet,
    ShoppingListViewSet,
    ShoppingTemplateViewSet,
    SupermarketViewSet,
)

router = DefaultRouter()
router.register("supermarkets", SupermarketViewSet, basename="supermarket")
router.register("templates", ShoppingTemplateViewSet, basename="shopping-template")
router.register("lists", ShoppingListViewSet, basename="shopping-list")
router.register("items", ShoppingItemViewSet, basename="shopping-item")

urlpatterns = router.urls
