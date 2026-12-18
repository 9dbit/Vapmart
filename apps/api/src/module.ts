import {StoreProfileService} from './store-profile';
import {ContentCmsService} from './content-cms';
import {SeoStudioService} from './seo-studio';
import {SeoProviderService} from './seo-provider';
import {SeoImageProviderService} from './seo-image-provider';
import {SeoDotPublicController} from './seo-dot-controller';
import {SeoStudioController} from './seo-studio-controller';
import {ContentAdminController,ContentPublicController} from './content-controller';
import {OrderManagementService} from './order-management';
import {CatalogAdminController,CatalogPublicController,CatalogCustomerController} from './catalog-controller';
import {CatalogWorkspaceService} from './catalog-workspace';
import {CustomerFavoritesService} from './customer-favorites';
import {CustomerFavoritesController} from './customer-favorites-controller';
import {CatalogImportService} from './catalog-import';
import {CatalogReviewsService} from './catalog-reviews';
import {HeroBannersService} from './hero-banners';
import {HeroBannersAdminController,HeroBannersPublicController} from './hero-banners-controller';
import {AdminProductRecordsService,AdminProductRecordsController} from './admin-product-records';
import {MediaLibraryService,MediaLibraryController} from './media-library';
import { Module } from '@nestjs/common';
import { AdminGuard, CustomerGuard, SupabaseAuthService } from './auth';
import {CoinPacksController,MemberController,DigitalOrderController,SandboxWebhookController} from './customer-controllers';
import {MemberCommerceService} from './member-commerce';
import {SandboxPaymentsService} from './sandbox-payments';
import { HealthController, CatalogController, AdminController, OrdersController, BrandsController, MediaController, CheckoutController } from './controllers';
import { DatabaseService } from './database';
import { ProductsService } from './products';
import {BrandsService} from './brands';
import {MediaService} from './media';
import {CheckoutService} from './checkout';
import {XenditSandboxClient} from './xendit-sandbox';
import {XenditPaymentSessionsService} from './xendit-payment-sessions';
import {XenditWebhookInboxService} from './xendit-webhook-inbox';
import {XenditWebhookController,XenditPaymentAdminController} from './xendit-controllers';
import {VoucherAdminService} from './vouchers';
import {PromotionAdminService} from './promotions';
import {PromotionAnalyticsService} from './promotion-analytics';
import {InventoryService} from './inventory';
import {WarehouseService} from './warehouses';
import {WarehouseController} from './warehouse-controller';
import {FulfillmentService} from './fulfillment';
import {FulfillmentAdminController,CustomerFulfillmentController} from './fulfillment-controller';
import {BrandInvitationsService} from './brand-invitations';
import {AdminBrandInvitationsController,AcceptBrandInvitationController} from './brand-invitations-controller';
import {InventoryController} from './inventory-controller';
import {BrandPortalService} from './brand-portal';
import {BrandPortalController,BrandAccessAdminController} from './brand-portal-controllers';
import {ShippingService} from './shipping';
import {CourierVisibilityService} from './courier-visibility';
import {JubelioShipmentClient} from './jubelio-shipment';
import {JubelioDispatchService} from './jubelio-dispatch';
import {ShippingController,ShippingAdminController} from './shipping-controller';
import {CourierManifestService} from './courier-manifests';
import {CourierEventService} from './courier-events';
import {CourierReturnService} from './courier-returns';
import {CourierAdminController,JubelioWebhookController,BiteshipWebhookController,CourierReturnAdminController,CourierReturnCustomerController,CourierTrackingCustomerController} from './courier-controllers';

@Module({
 controllers:[SeoDotPublicController,SeoStudioController,ContentAdminController,ContentPublicController,CustomerFavoritesController,XenditWebhookController,XenditPaymentAdminController,CatalogAdminController,CatalogPublicController,CatalogCustomerController,HeroBannersAdminController,HeroBannersPublicController,AdminProductRecordsController,MediaLibraryController,HealthController,CatalogController,AdminController,OrdersController,BrandsController,MediaController,CheckoutController,CoinPacksController,MemberController,DigitalOrderController,SandboxWebhookController,BrandPortalController,BrandAccessAdminController,ShippingController,ShippingAdminController,CourierAdminController,JubelioWebhookController,BiteshipWebhookController,CourierReturnAdminController,CourierReturnCustomerController,CourierTrackingCustomerController,InventoryController,WarehouseController,FulfillmentAdminController,CustomerFulfillmentController,AdminBrandInvitationsController,AcceptBrandInvitationController],
 providers:[SeoImageProviderService,SeoProviderService,SeoStudioService,ContentCmsService,CustomerFavoritesService,XenditSandboxClient,XenditPaymentSessionsService,XenditWebhookInboxService,StoreProfileService,OrderManagementService,CatalogWorkspaceService,CatalogImportService,CatalogReviewsService,HeroBannersService,AdminProductRecordsService,MediaLibraryService,DatabaseService,ProductsService,BrandsService,MediaService,CheckoutService,VoucherAdminService,PromotionAdminService,PromotionAnalyticsService,SupabaseAuthService,AdminGuard,CustomerGuard,MemberCommerceService,SandboxPaymentsService,BrandPortalService,ShippingService,CourierVisibilityService,JubelioShipmentClient,JubelioDispatchService,CourierManifestService,CourierEventService,CourierReturnService,InventoryService,WarehouseService,FulfillmentService,BrandInvitationsService]
})
export class AppModule {}
