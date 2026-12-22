# Australian Online Safety Act 2021 (Cth): Handoff & Architecture Briefing

**Owner:** `osa-compliance-specialist`. **Scope:** reference briefing on the Online Safety Act 2021 (Cth) and related frameworks for architecture sessions; a summary, not statute text. Acceptance criteria derived from it live in `docs/implementation/slice2a-design-note.md`.

> **Disclaimer:** This document is the author's own personal research, prepared for a concept demo that is not production-ready. It is not legal advice, and it is not authoritative. The section references, penalty figures and dates were checked against the primary sources listed in Section 6 on 2026-12-22 by an AI assistant reading the Federal Register of Legislation and eSafety's published pages, not by a lawyer, and may still contain errors, omissions or simplifications; the law is also changing (amendments already enacted commence on 2 December 2027). Items marked "not verified" were not confirmed from a primary source. Do not rely on it for any compliance decision: independently confirm everything against the legislation itself and the eSafety Commissioner's materials, and obtain advice from a qualified legal adviser. This document does not represent the views of, and is not endorsed by, any employer, vendor (including Auth0, Persona or ConnectID) or regulator.

## Executive Summary
This document provides a legal, regulatory, and technical briefing on the **Online Safety Act 2021 (Cth)** (OSA) and related frameworks managed by the Australian eSafety Commissioner. It is designed to be passed into software architecture and development sessions to guide the design of compliant identity management, age verification, and access control systems.

Statutory references below were checked against the Federal Register of Legislation and eSafety's published pages on 2026-12-22; see [Section 6 (Sources)](#6-sources-and-statutory-references) and cite-keys such as [S1]. Statements not confirmed from a primary source are marked "not verified".

---

## 1. Statutory Foundations & Service Classifications

Under the *Online Safety Act 2021*, regulatory duties depend on the **functional purpose** of a digital service rather than its top-level domain.

### 1.1 Age-Restricted Social Media Platform (Part 4A, Section 63C)
* **Definition:** An electronic service where the sole or a significant purpose is to enable **online social interaction** between 2 or more end-users, the service allows end-users to link to or interact with other end-users, and allows end-users to post material, plus any further conditions in the legislative rules (s 63C(1)(a)) [S1]. The *Online Safety (Age-Restricted Social Media Platforms) Rules 2025* add the condition that the service has a recommender feature or a logged-in feature (rules s 4A) [S9].
* **Exclusions:** Online social interaction does not include (for example) online business interaction (s 63C(1) Note 1), and "social purposes" does not include business purposes (s 63C(2) Note) [S1]. Services are excluded if none of the material is accessible in Australia or if the service is specified in the legislative rules (s 63C(6)) [S1]. The Rules specify classes whose sole or primary purpose is messaging/email/calling, online gaming with other end-users, sharing product/service information, professional networking, education, or health (rules s 5(1)) [S9]. The exclusions for gaming and messaging therefore come from the Rules, not from s 63C itself.

### 1.2 Designated Internet Service (DIS) (Section 14)
* **Definition:** A service that allows end-users to access material using an internet carriage service (or delivers material to equipment by means of one), other than a social media service, a relevant electronic service, an on-demand program service, or a service the Minister specifies (s 14(1)) [S1]. Websites and e-commerce stores generally fall here.
* **Application:** Standard retail platforms selling non-restricted goods are DIS. Part 4A's minimum age obligation applies to age-restricted social media platforms, not to DIS as such; a DIS that also offers social features must be assessed against s 63C and the Rules.

### 1.3 Relevant Electronic Service (RES) (Section 13A)
* **Definition:** Email, instant messaging, SMS, MMS, chat services, services that enable end-users to play online games with other end-users, and services specified in the legislative rules (s 13A(1)) [S1].

---

## 2. 16+ Minimum Age Framework (Part 4A)

Part 4A establishes Australia's social media minimum age requirement. The register shows Part 4A in Compilation No. 5 of the Act, with the penalty amounts below [S1].

### 2.1 Core Obligation (Section 63D)
Providers of age-restricted social media platforms must take **reasonable steps** to prevent age-restricted users from having accounts (s 63D); an age-restricted user is an Australian child who has not reached 16 (s 5) [S1]. The obligation took effect on **10 December 2025**, the day specified by the Minister under s 63E(2) [S8].
* **Civil penalty:** 60,000 penalty units (s 63D) [S1]. The amount was 30,000 units until the *Online Safety Amendment (Strengthening Enforcement for the Social Media Minimum Age) Act 2026* (Sch 1 items 1-3), which applies to conduct engaged in on or after 12 September 2026 (Sch 1 item 6) [S6].
* **Body corporate maximum:** The court may order a pecuniary penalty of up to 5 times the penalty specified for a body corporate (Regulatory Powers Act s 82(5)(a), applied by OSA s 162) [S4][S1], so up to 300,000 units. At $364 per penalty unit (Section 4.1) that is up to $21,840,000 for a person other than a body corporate (60,000 units) and up to $109,200,000 for a body corporate (300,000 units). The statute states no turnover-based alternative for s 63D.

### 2.2 Age Verification Restrictions & User Rights (Sections 63DA and 63DB)
* **Prohibition on government ID / accredited Digital ID for age assurance:** A provider must not (a) collect government-issued identification material, or (b) use an accredited service (within the meaning of the *Digital ID Act 2024*) for the purpose of complying with s 63D, or for purposes that include it (s 63DB(1)). Civil penalty: 60,000 penalty units [S1]. This is a civil penalty provision, not a criminal offence.
* **Alternative means exception:** The prohibition does not apply if the provider provides alternative means (not involving government ID or accredited services) for an individual to assure the provider that they are not an age-restricted user, and those means are reasonable in the circumstances (s 63DB(2)); the provider bears the evidential burden for this exception [S1]. "Government-issued identification material" includes identification documents issued by the Commonwealth, a State or a Territory and government-issued digital IDs (s 63DB(4)) [S1].
* **Information that must not be collected:** A provider must not collect information of a kind specified in the legislative rules for the purpose of complying with s 63D (s 63DA(1); 60,000 penalty units); the Minister must first seek advice from the Commissioner and the Information Commissioner (s 63DA(2)) [S1]. Whether any rules have been made under s 63DA(1) is not verified.

### 2.3 Privacy, Consent & Mandatory Data Destruction (Section 63F)
* **Use or disclosure limit and consent:** If an entity holds personal information collected for the purpose of (or including the purpose of) taking reasonable steps under s 63D, and uses or discloses it other than for determining whether the individual is an age-restricted user, in the circumstances in APP 6.2(b)-(e), or with consent, the use or disclosure is taken to be an interference with privacy covered by s 13 of the *Privacy Act 1988* (s 63F(1)). Where consent is relied on it must be voluntary, informed, current, specific and unambiguous, and the individual must be able to withdraw it in an easily accessible manner (s 63F(2)) [S1].
* **Mandatory data destruction:** The entity "must destroy the information after using or disclosing it for the purposes for which it was collected" (s 63F(3)(a)); a failure to destroy is taken to be an interference with privacy covered by s 13 of the Privacy Act (s 63F(3)(b)) [S1]. The text says "after using or disclosing it for the purposes for which it was collected", not "immediately".
* **Privacy Act penalties:** Section 13 of the Privacy Act defines interferences with privacy; the penalties are in other sections. For a serious interference (s 13G), a body corporate faces a maximum of the greatest of $50,000,000, 3 times the value of the benefit obtained (if the court can determine it), or, if the court cannot determine the benefit, 30% of adjusted turnover during the breach turnover period; a person other than a body corporate faces up to $2,500,000 (s 13G(2)-(3)) [S5]. For a non-serious interference the limit is 2,000 penalty units (s 13H(3)) [S5], which is $728,000 at $364 per unit; whether the body-corporate multiple in Regulatory Powers Act s 82(5)(a) affects s 13H is not verified. Whether a particular failure to destroy would be a "serious" interference is a matter for a court (s 13G(1B)); this document does not assess it.

---

## 3. 18+ Content Restriction Framework (Part 9 - Online Content Scheme)

### 3.1 Class 2 Material
Part 9 regulates online content accessible in Australia, including material unsuitable for minors.
* **Class 2 material (Section 107):** Films, publications and computer games classified (or likely to be classified, if unclassified) as **X 18+**, **R 18+**, **Category 1 restricted** or **Category 2 restricted** under the National Classification Scheme, and other material that would likely be classified X 18+ or R 18+ if classified like a film (s 107(1)) [S1].

### 3.2 Restricted Access Systems (Section 108) and where the obligations come from
* **What s 108 does:** It empowers the Commissioner to declare, by legislative instrument, that a specified access-control system is a restricted access system for material (s 108(1)) [S1]. It does not itself oblige a provider to use one. The current declaration is the *Online Safety (Restricted Access Systems) Declaration 2022*, made under s 108(1), which applies to class 2 material covered by s 107(1)(f)-(l) (the R 18+ categories) and requires, among other things, an application for access with a declaration of being at least 18 and reasonable steps to confirm age (Declaration ss 5-9) [S10].
* **Where an obligation to restrict access arises:** In the Act, a remedial notice under s 119 may require a provider (of a service provided from Australia) to take all reasonable steps to remove R 18+ class 2 material or subject access to a restricted access system, and failing to comply with a remedial notice is a civil penalty under s 121 [S1]. Separately, the registered Age-Restricted Material Codes (class 1C and class 2) impose age-assurance and related measures on industry sections (Section 3.3) [S11].

### 3.3 Industry Codes and Standards (Part 9, Division 7)
* **Terminology (eSafety):** eSafety now calls the codes developed under notices issued in 2022 the **Unlawful Material Codes** (class 1A and 1B; formerly "Phase 1") and the later codes the **Age-Restricted Material Codes** (class 1C and class 2; formerly "Phase 2") [S12].
* **Eight industry sections:** The notices were issued for eight sections of the online industry: social media services, relevant electronic services, designated internet services, search engine services, app distribution services, hosting services, internet carriage services, and equipment suppliers/manufacturers/installers [S11]. The Age-Restricted Material Codes comprise nine codes (social media core features and messaging features are separate codes) across those eight sections [S11].
* **Registration and commencement (eSafety register):**
  * Unlawful Material Codes for five sections registered 16 June 2023, in effect 16 December 2023; search engine code registered 12 September 2023, in effect 12 March 2024.
  * Unlawful Material Standards for relevant electronic services and designated internet services (class 1A/1B) registered 21 June 2024, in effect 22 December 2024.
  * Age-Restricted Material Codes for hosting, internet carriage and search engine services registered 27 June 2025, in effect from 27 December 2025; codes for app distribution, social media (core and messaging), equipment, relevant electronic services and designated internet services registered 9 September 2025, in effect from 9 March 2026, "with some measures commencing later" [S11].
* **Enforcement:** For a code, the Commissioner may direct a participant to comply and failing to comply with that direction is a civil penalty of 60,000 units (s 143(1)-(2)); for a registered industry standard, failing to comply is directly a civil penalty of 60,000 units (s 146(1)) [S1].
* **Scheduled repeal:** Division 7 of Part 9 (industry codes and standards) is repealed by Schedule 3 (item 5) of the *Online Safety Amendment (Digital Duty of Care) Act 2026*, which commences on 2 December 2027 (Act s 2, table item 3) [S7]. Whether and how the registered codes continue is not verified.

---

## 4. Legal, Regulatory & Commercial Impact Summary

### 4.1 Penalty-unit value and arithmetic
* A penalty unit is $364 for the Commonwealth from 1 July 2026 (Crimes (Amount of a Penalty Unit) Instrument 2026, s 5, made 15 June 2026 under Crimes Act 1914 s 4AA(1A)) [S3]. Before indexation s 4AA(1) states $330 [S2]. Section 4AA(8) says the increased amount applies "only to offences committed on or after the indexation day" [S2]; how that provision applies to civil penalty contraventions was not verified, so figures below use $364 for conduct on or after 1 July 2026 and $330 would apply for earlier conduct.
* Body corporate maximum is 5 times the specified penalty (Regulatory Powers Act s 82(5)(a)) [S4].
* Examples at $364: 60,000 units = $21,840,000; 300,000 units = $109,200,000; 6,000 units = $2,184,000; 30,000 units = $10,920,000; 1,000 units = $364,000; 2,000 units = $728,000.

| Regulatory Measure | Trigger / Offence | Maximum Statutory Penalty / Impact | Citation |
| :--- | :--- | :--- | :--- |
| **Minimum Age Non-Compliance** | Failure to take reasonable steps to prevent age-restricted users having accounts | Civil penalty 60,000 units: $21.84M (non-body-corporate); body corporate up to 300,000 units, $109.2M. (30,000 units for conduct before 12 Sep 2026.) | s 63D [S1][S6]; RPA s 82(5) [S4] |
| **Prohibited ID Enforcement** | Collecting government ID or using an accredited Digital ID service for s 63D compliance, without the s 63DB(2) alternatives | Civil penalty 60,000 units (same maxima as above) | s 63DB(1)-(2) [S1] |
| **Prohibited Information Collection** | Collecting information of a kind specified in legislative rules for s 63D compliance | Civil penalty 60,000 units | s 63DA(1) [S1] |
| **Privacy / Retention Failure** | Failing to destroy age-assurance personal information after use | Deemed interference with privacy; Privacy Act s 13G (serious): body corporate greatest of $50M, 3x benefit, or 30% adjusted turnover (if benefit not determinable); s 13H otherwise: 2,000 units | s 63F(3) [S1]; Privacy Act ss 13G, 13H [S5] |
| **Industry Code / Standard Breach** | Failing to comply with a Commissioner's direction to comply with a registered code; failing to comply with a registered industry standard | Civil penalty 60,000 units (body corporate up to 300,000 units, $109.2M). No turnover-based alternative in the current Act | ss 143(2), 146(1) [S1] |
| **Notice Non-Compliance** | Failing to comply with a removal notice, remedial notice, link deletion notice or app removal notice | Civil penalty 6,000 units ($2.184M; body corporate up to 30,000 units, $10.92M). Was 500 units before 3 Dec 2026 | ss 111, 116, 121, 125, 129 (also 67, 80, 91) [S1][S7] |
| **Public Naming** | Commissioner satisfied a platform provider contravened s 63D, 63DA(1) or 63DB(1) | Commissioner may publish a statement on its website if appropriate; the Information Commissioner has a parallel power for s 63F privacy contraventions | ss 63J, 63K [S1] |
| **Class 2 Service Provider Statement** | 2+ occasions in 12 months of class 2 material (s 107(1)(a)-(e)) on a service provided from Australia contravening its terms of use | Commissioner may publish a statement | s 118A [S1] |
| **App Removal Notice** | App distribution service enables download of an app facilitating class 1 material, after 2+ occasions and unmet removal notices in the previous 12 months | Notice requiring the provider to cease enabling downloads in Australia; relates to class 1 material only | ss 128-129 [S1] |
| **Federal Court Cessation Order** | 2+ contraventions of civil penalty provisions of Part 9 in 12 months, resulting in a significant community safety risk | Court may order the provider to cease providing the social media service (s 156), relevant electronic service (s 157) or designated internet service (s 158), or an ISP to cease supplying an internet carriage service (s 159) | ss 156-159 [S1] |

**Digital duty of care (not yet in force):** The *Online Safety Amendment (Digital Duty of Care) Act 2026* inserts a duty with a body-corporate civil penalty of the greater of 300,000 units and 5% of global turnover (new ss 26C, 27B(1)); Schedules 2 and 3 commence on 2 December 2027 [S7]. The 5% global turnover alternative does not apply to the current code/standard provisions.

---

## 5. Demonstration Architecture: Anime & Pokémon E-Commerce Platform

### 5.1 Business Context & Problem Statement
The target platform is a multi-purpose retail and community website selling Anime and Pokémon goods. It requires a 3-tier progressive access model to balance user experience, e-commerce conversion, and legal compliance.

### 5.2 Progressive Access Architecture
```
┌────────────────────────────────────────────────────────────────────────┐
│                        PUBLIC STORE (Tier 0)                           │
│  • Function: E-Commerce Storefront (Books, Plushies, Booster Packs)    │
│  • Classification: Designated Internet Service (DIS) - Business Use    │
│  • Age Requirement: None (All Ages)                                    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                  Step-Up Auth (User Requests Social Features)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   COMMUNITY FAN LOUNGE (Tier 1)                        │
│  • Function: User Profiles, Social Feed, Trading Decklists, Messaging  │
│  • Classification: Age-Restricted Social Media Platform                │
│  • Age Requirement: 16+ Minimum Age (Part 4A, Section 63C/63D)         │
│  • Verification: Non-Government Alternative Age Check (Persona/ConnectID)│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                  Step-Up Auth (User Requests R18+ Media Access)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   COLLECTOR'S VAULT (Tier 2)                           │
│  • Function: Catalog of R18+ Japanese Games & Restricted Media         │
│  • Classification: Class 2 Material (Part 9, Section 107/108)          │
│  • Age Requirement: 18+ Restricted Access System                       │
│  • Verification: High-Assurance Age Verification (Persona/ConnectID)   │
└────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Technical Stack Integration Strategy
1. **Auth0 (Identity Provider & Token Management):**
   * Manages authentication, session tokens, and identity claims.
   * Uses **Auth0 Actions** to intercept access requests to Tier 1 and Tier 2 routes.
   * Evaluates custom JWT claims: `{"age_verified_16": true}` and `{"age_verified_18": true}`.
   * Enforces **Step-Up Authentication** redirecting to age assurance providers when claims are missing.
2. **Persona (withPersona.com):**
   * Acts as an age assurance partner providing facial age estimation, zero-knowledge verification, or document verification.
3. **ConnectID (auspayplus.com.au/solutions/connectid):**
   * Provides Australian bank-backed identity verification as an alternative high-assurance identity provider.
4. **Stateless Privacy Execution:**
   * Verification providers verify age statelessly. Once Auth0 receives verification confirmation, it attaches the boolean claim to the user profile and discards raw PII to comply with Section 63F data destruction rules.

---

## 6. Sources and Statutory References

All sources accessed 2026-12-22. Where the Federal Register of Legislation was used, the "latest" version at that date is stated; further amendments are already scheduled (the register lists later versions starting 1 January 2027 and 2 December 2027), so re-check the register before relying on any figure.

* **[S1] Online Safety Act 2021 (Cth)**, Compilation No. 5, **C2026C00552**, in force from 3 December 2026 (registered 15 December 2026); it supersedes C2024C00852 (11 December 2024 to 11 September 2026) and C2026C00396 (12 September to 2 December 2026). Federal Register of Legislation: https://www.legislation.gov.au/C2021A00076/latest/text (versions: https://www.legislation.gov.au/C2021A00076/latest/versions). Part 4A is ss 63A-63K (including Division 4A, ss 63HA-63HG); Part 9 is ss 105-160; Part 10 (enforcement) is ss 161-165.
* **[S2] Crimes Act 1914 (Cth) s 4AA** (C2026C00528): https://www.legislation.gov.au/C1914A00012/latest/text
* **[S3] Crimes (Amount of a Penalty Unit) Instrument 2026** (F2026N00424), s 5 ($364, commencing 1 July 2026): https://www.legislation.gov.au/F2026N00424/asmade/text
* **[S4] Regulatory Powers (Standard Provisions) Act 2014 (Cth) s 82** (C2024C00118): https://www.legislation.gov.au/C2014A00093/latest/text
* **[S5] Privacy Act 1988 (Cth) ss 13, 13G, 13H** (C2026C00555): https://www.legislation.gov.au/C2004A03712/latest/text
* **[S6] Online Safety Amendment (Strengthening Enforcement for the Social Media Minimum Age) Act 2026** (C2026A00083): https://www.legislation.gov.au/C2026A00083/asmade/text
* **[S7] Online Safety Amendment (Digital Duty of Care) Act 2026** (C2026A00117): https://www.legislation.gov.au/C2026A00117/asmade/text
* **[S8] Online Safety (Day of Effect of Social Media Minimum Age) Instrument 2025** (F2025N00628): https://www.legislation.gov.au/F2025N00628/asmade/text
* **[S9] Online Safety (Age-Restricted Social Media Platforms) Rules 2025** (F2025L00889; compilation F2026C00329 from 26 March 2026): https://www.legislation.gov.au/F2025L00889/latest/text
* **[S10] Online Safety (Restricted Access Systems) Declaration 2022** (F2022L00032): https://www.legislation.gov.au/F2022L00032/latest/text
* **[S11] eSafety Commissioner, Register of Online Safety Codes and Standards** (registration dates, commencement, eight industry sections): https://www.esafety.gov.au/industry/codes/register-online-industry-codes-standards
* **[S12] eSafety Commissioner, Background to the Age-Restricted Codes** (naming; "Phase 2" is the earlier name): https://www.esafety.gov.au/industry/codes/background-to-the-age-restricted-codes
* **Digital ID Act 2024 (Cth):** referred to in s 63DB(1)(b) and (4) as defining "accredited service" and "digital ID"; its own provisions were not reviewed.
* **Not verified:** whether any legislative rules have been made under s 63DA(1); how Crimes Act s 4AA(8) applies to civil penalty contraventions; the content of the individual registered codes (only registration data was checked); the status of the codes after 2 December 2027.
