# Contributing to Carry My Parcel ZW

## Engineering Standards
1. **Branching:** Use `feat/<scope>-<desc>`, `fix/<scope>-<desc>`, or `chore/<scope>-<desc>` off `main`.
2. **Commits:** Follow Conventional Commits (`feat(matching): add aggregate multi-parcel detour calculation`).
3. **Security First:** Never commit `.env`, API keys, plaintext passwords, or plaintext OTPs. Never trust client-supplied booking statuses or payment confirmations.
4. **Database Changes:** Always create forward-only Prisma migrations. Destructive production migrations require an expand-and-contract plan and verified backup.
5. **Quality Gates:** Before opening a PR, ensure `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` pass cleanly.
