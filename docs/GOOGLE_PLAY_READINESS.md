# ADPAYON Google Play Internal Testing Readiness

## 1. Public Policy & Deletion URLs
- **Privacy Policy URL:** `https://adpayon-client-api.onrender.com/privacy` (also `/privacy-policy`)
- **Account Deletion URL:** `https://adpayon-client-api.onrender.com/account-deletion` (also `/privacy/delete-account`)

## 2. In-App Account Deletion Flow
- Path: `Profile (My Account) -> Delete Account Permanently -> Warning -> Send OTP -> Verify OTP -> Final Confirmation (type DELETE) -> Account Deleted`
- Security: Dedicated `ACCOUNT_DELETION` OTP purpose bound to authenticated user ID and verified mobile number; rejects login/auth OTPs; blocks `ADMIN`, `OWNER_ADMIN`, and `SUB_ADMIN` accounts; blocks deletion while pending withdrawals exist; revokes all `AuthSession`s and increments `sessionVersion`; deletes `DevicePushToken`s; anonymizes user PII while retaining immutable wallet ledger entries, withdrawal records, and anonymized referral tree IDs for statutory/anti-fraud compliance.

## 3. Data Safety Summary
- **Collected:** Name, +91 mobile number (OTP auth), optional email, optional KYC submission details, push notification token (when permitted), IP address & user-agent (security/rate-limiting), task/academy activity.
- **Not Collected:** Contacts, SMS inbox, call logs, background location, photo gallery (only user-selected proof/KYC uploads via system picker).
- **Encryption & Deletion:** All API traffic uses HTTPS/TLS. Refresh tokens are stored in Android Keystore via `expo-secure-store`. Users can delete their account in-app or via the public account deletion page.

## 4. Permissions & Native Queries
- `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`
- Scoped package query: `com.sfarmart.userapp` (for task verification)
- Play Install Referrer (`com.android.installreferrer`) for referral attribution

## 5. Advertising, Points & Payout Disclosures
- **AdMob:** Disabled by default (`globalAdsEnabled: false`, all 26 placements disabled). Zero live ads are served and no ad-view rewards exist.
- **Promotional Points:** Earned from daily attendance, academy, games, and social tasks; non-cash platform points that do not auto-convert to INR/USD cash.
- **Payouts & Financial Catalogue:** Real INR/USD payouts remain disabled until authorized payment partners and compliance checks are enabled. Financial Catalogue entries are informational previews only.

## 6. Reviewer App Access Instructions
- **Expo Project:** `@adpayon78/adpayon` (`com.adpayon.app`)
- **EAS Profile:** `play-internal` (`app-bundle`, `store`, `EXPO_PUBLIC_API_URL=https://adpayon-client-api.onrender.com/api`)
- **Reviewer Login:** Use the Staging Reviewer access flow on the login screen (or authorized staging test mobile number) to inspect customer features without bypassing production OTP controls.
