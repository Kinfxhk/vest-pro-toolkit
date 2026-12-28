# Archived roadmap · Vest Pro Toolkit

**Historical reference only.** Maintenance ended with the [v1.3.4 community wrap-up](../README.md). There is no active development queue or planned store release. The former roadmap described design ideas, including several features that never shipped.

## Code retained from the original work

- [Risk calculations](../src/shared/risk-math.js) cover account-based sizing, spread, slippage and what-if estimates.
- [Copy Monitor helpers](../src/shared/copy-monitor-state.js) calculate account risk and sort account metadata.
- [Discipline Lock](../src/shared/discipline-lock.js) contains standalone entry cooldown logic. Its presence in the source does not establish a global trading restriction.
- [Red Folder](../src/content/red-folder.js) uses the [bundled calendar](../src/shared/offline-macro-schedule.js) as a finite fallback. Its last event is dated 25 June 2027. Events are never extrapolated.

## Ideas retired with the roadmap

Additional languages, a journal, CSV exports, chart price alerts, more discipline controls and further store work were proposals. The final interface has six languages. The active behavior of consent, account access, trading modes, referral codes and optional integrations is described in the [README](../README.md) and [privacy notice](../PRIVACY.md).

The original planning document remains available in the Git history of this file.
