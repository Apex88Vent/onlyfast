export const appleProMonthly2027 = 'app.onlyfast.2027.pro_monthly';

export type AppleOfferPurchase = {
  environment: 'sandbox' | 'production';
  transactionId: string;
  purchasedAt: number;
  expiresAt: number;
  refunded: boolean;
};

export type AppleOfferVerifier = (purchase: AppleOfferPurchase) => Promise<boolean>;

export function matchesTulsaOffer(transaction: {
  bundleId?: string;
  environment?: string;
  productId?: string;
  transactionId?: string;
  purchaseDate?: number;
  expiresDate?: number;
  inAppOwnershipType?: string;
  offerType?: number;
  offerIdentifier?: string;
  offerDiscountType?: string;
  offerPeriod?: string;
  price?: number;
  revocationDate?: number;
}, purchase: AppleOfferPurchase): boolean {
  return transaction.bundleId === 'app.onlyfast' &&
    transaction.environment === (purchase.environment === 'sandbox' ? 'Sandbox' : 'Production') &&
    transaction.productId === appleProMonthly2027 && transaction.transactionId === purchase.transactionId &&
    transaction.purchaseDate === purchase.purchasedAt && transaction.expiresDate === purchase.expiresAt &&
    transaction.inAppOwnershipType === 'PURCHASED' && (transaction.revocationDate == null || purchase.refunded) &&
    transaction.offerType === 3 && transaction.offerIdentifier === 'TULSA2027' &&
    transaction.offerDiscountType === 'FREE_TRIAL' && (transaction.offerPeriod == null || transaction.offerPeriod === 'P1M') &&
    (transaction.price == null || transaction.price === 0);
}
