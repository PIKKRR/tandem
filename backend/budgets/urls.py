from rest_framework.routers import DefaultRouter

from budgets.views import (
    BudgetAccountViewSet,
    BudgetTagViewSet,
    BudgetTransactionViewSet,
)

router = DefaultRouter()
router.register("accounts", BudgetAccountViewSet, basename="budget-account")
router.register(
    "transactions", BudgetTransactionViewSet, basename="budget-transaction"
)
router.register("tags", BudgetTagViewSet, basename="budget-tag")

urlpatterns = router.urls
