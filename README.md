# Eren Gateway

Deploy on Vercel with env vars: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, FIREBASE_DATABASE_URL, KEY_ENCRYPTION_SECRET (32+ chars), RESEND_API_KEY, MAIL_FROM (verified Resend domain).

Add gateway.erenhq.in in Vercel, Resend and Firebase Auth authorized domains. Enable Google and Email/Password sign-in.

Setup: paste the new Firebase web config in config.js, and publish database.rules.json in Realtime Database rules.
