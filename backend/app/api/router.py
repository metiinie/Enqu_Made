from fastapi import APIRouter

from app.api.v1 import (
    account,
    admin,
    artisans,
    auth,
    cart,
    catalogue,
    checkout,
    content,
    cron,
    health,
    leaderboard,
    reviews,
    seller,
    uploads,
    webhooks,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(account.router)
api_router.include_router(account.wishlist_router)
api_router.include_router(cart.router)
api_router.include_router(checkout.router)
api_router.include_router(webhooks.router)
api_router.include_router(cron.router)
api_router.include_router(uploads.router)
api_router.include_router(catalogue.router)
api_router.include_router(content.router)
api_router.include_router(artisans.router)
api_router.include_router(artisans.enquiries_router)
api_router.include_router(reviews.router)
api_router.include_router(leaderboard.router)
api_router.include_router(seller.router)
api_router.include_router(admin.router)
