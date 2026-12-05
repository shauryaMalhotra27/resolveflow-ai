# ResolveFlow AI — Deployment Guide

1. **Environment Variables (`backend/.env`):** `DATABASE_URL` (`pglite://...` locally or `postgresql://...` in production), `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL`, optional `GEMINI_API_KEY`, `RESEND_API_KEY`.
2. **Frontend (`web/.env.local`):** `NEXT_PUBLIC_API_URL` targeting the ResolveFlow NestJS API origin.
3. **Migrations:** Execute `npx prisma migrate deploy` against PostgreSQL before starting `node dist/src/main.js`.
