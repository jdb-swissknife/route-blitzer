# Team Email Options — Field Sales Reps

**Research date tag:** `2026-08-26`  
**Need:** Company email addresses for Erica's sales team — minimal inbound, plus a username for signing up for systems/software.  
**Comparison baseline:** Google Workspace (John's current platform on trustmvs.com).  
**Team assumption:** ~10 users (managers + reps). Adjust math as headcount is confirmed.

## Summary comparison

| Provider / plan | Price | 10-user annual cost | Notes |
|---|---|---:|---|
| **Purelymail** (simple pricing) | **$10/year flat** | **$10** | No hard limits on users, domains, or storage (fair use). Cheapest real-team option. |
| **Migadu Micro** | $19/year flat | **$19** | Swiss provider. Unlimited mailboxes/addresses/domains on one account; limits apply **per account, not per mailbox**. See Migadu detail section below. |
| **Zoho Mail — Forever Free** | $0 | **$0** | 1 domain, max 5 users, 5 GB/user, web/mobile only (no IMAP/POP/ActiveSync). Too small if team >5. |
| **Zoho Mail Lite** | **$1/user/mo** (annual billing) | **~$120** | Real per-user mailboxes on custom domain. 5–10 GB/user. Best balance of cheap + normal. |
| **Google Workspace Business Starter** | $7/user/mo annual ($8.40 flexible) | **$840** | Same platform John already administers. 30 GB pooled storage, full Gmail. Priciest per rep for minimal use. |
| **Microsoft 365 Business Basic** | $7/user/mo annual ($8.40 monthly) | **$840** | 50 GB mailbox, 1 TB OneDrive, Teams, web Office. Went up from $6 to $7 effective July 1, 2026. |

## Recommendation

1. **Cheapest that fully works: Purelymail** — ~$10/year for the whole team on a custom domain (e.g., a trustmvs.com or new rep-domain). Best when reps just need an identity + light inbound.
2. **Best balance: Zoho Mail Lite at $1/user/month** — proper individual mailboxes, admin console, cheap, and scales cleanly if reps start using email more.
3. **Operationally simplest: stay on Google Workspace** — one admin, proven setup, but ~$84/user/year is overkill for minimal inbound.
4. **Migadu Micro** is extremely cheap but the low daily send limit makes it risky for follow-up email; use Mini if Migadu is preferred.

## Migadu detail (per John's request)

**Company:** Yes — Swiss. Small, bootstrapped, independent, self-funded, profitable company registered in Switzerland, founded 2014 by Michael Bruderer and Dejan Strbac. Standards-oriented (IMAP/SMTP/JMAP/POP), open-source-leaning stack, continuous mailbox backups, email + ticket support (no phone/chat).

**Pricing (per Migadu account, NOT per mailbox — unlimited mailboxes, addresses, aliases, and domains included):**

| Plan | Annual | Storage | Support |
|---|---:|---|---|
| Micro | **$19/yr** (annual only) | 5 GB (soft) | Best effort |
| Mini | $90/yr ($9/mo) | 30 GB (soft) | Best effort |
| Standard | $290/yr | 100 GB | Office hours |
| Maxi | $990/yr | 500 GB | Priority 24x7 |

**Micro plan limits and exclusions:**

- Community/third-party sources report **~20 outgoing / ~200 incoming emails per day, account-wide** (Migadu's own page says limits are per account across all mailboxes; official page does not print the exact numbers). Exceeding gets ~25% tolerance, then deferral/rejection.
- Excludes: mailbox-level limit settings, multi-administrator access, some higher-tier features.
- Domains: no enforced limit (they may inquire at unusual volume).
- Storage is soft — mail never bounces for quota; sustained overage prompts an upgrade request.

**Fit for the rep team:** A single Micro account covers ~10 rep addresses on your domain for $19/yr. With minimal inbound and near-zero outbound it works. The catch: **20 outgoing/day is shared across ALL reps** — one rep following up with 10 homeowners eats half the day's budget. If reps will send follow-ups (they will), **Mini ($90/yr, ~100 outgoing/day reported) is the safer Migadu tier** — still absurdly cheap.

**DECISION (John, 2026-08-26):** Erica's team starts on **Micro**; step up to **Mini when limits are hit**. Both are good value.

**Trade-offs vs Purelymail:** Migadu = real Swiss company, real support, soft limits, slightly higher cost. Purelymail = one dev, $10/yr, no stated hard limits but thinner long-term certainty. Both fine for identity + minimal inbound.

## Caveats

- Prices verified via vendor pricing pages and search on 2026-08-26; re-check at signup (Google/Microsoft both had 2026 price increases; some sources show Google Starter at $7.20/user).
- If reps only need login identities (not real mailboxes), alias strategies on Purelymail/Migadu make the cost near zero.
- Deliverability for cold outbound is a separate question — none of these should be used for bulk cold email from rep accounts.

## Sources

- https://www.zoho.com/mail/zohomail-pricing.html
- https://purelymail.com/pricing
- https://migadu.com/pricing/
- https://workspace.google.com/pricing
- https://www.microsoft.com/en-us/microsoft-365/business/microsoft-365-plans-and-pricing
- https://www.microsoft.com/en-us/licensing/news/2026-m365-packaging-pricing-updates
