# Australian Online Safety Act 2021 (Cth): Handoff & Architecture Briefing

**Owner:** `osa-compliance-specialist`. **Scope:** reference briefing on the Online Safety Act 2021 (Cth) and related frameworks for architecture sessions; a summary, not statute text. Acceptance criteria derived from it live in `docs/slice2a-design-note.md`.

## Executive Summary
This document provides a comprehensive legal, regulatory, and technical briefing on the **Online Safety Act 2021 (Cth)** (OSA) and related frameworks managed by the Australian eSafety Commissioner. It is designed to be passed into software architecture and development sessions to guide the design of compliant identity management, age verification, and access control systems.

---

## 1. Statutory Foundations & Service Classifications

Under the *Online Safety Act 2021*, regulatory duties depend on the **functional purpose** of a digital service rather than its top-level domain.

### 1.1 Age-Restricted Social Media Platform (Part 4A, Section 63C)
* **Definition:** An electronic service where the sole or a significant purpose is enabling **online social interaction** between two or more end-users, allowing users to link, interact, and post content (s 63C(1)).
* **Exclusions:** Explicitly excludes **online business interaction** (s 63C(1) Note 1) and services used solely for business purposes (s 63C(2)). Online gaming without standalone social feeds and standalone messaging services are generally excluded.

### 1.2 Designated Internet Service (DIS) (Section 14)
* **Definition:** Websites, e-commerce stores, web applications, and file storage services accessible to Australian end-users that are not social media services or relevant electronic services (s 14).
* **Application:** Standard retail platforms selling non-restricted goods are DIS and are not subject to social media account minimum age rules.

### 1.3 Relevant Electronic Service (RES) (Section 13A)
* **Definition:** Communication-centric services including email, instant messaging, SMS/MMS, chat services, and online multiplayer games (s 13A).

---

## 2. 16+ Minimum Age Framework (Part 4A)

Part 4A establishes Australia's social media minimum age requirement.

### 2.1 Core Obligation (Section 63D)
Providers of age-restricted social media platforms must take **reasonable steps** to prevent age-restricted users (under 16 years of age) from holding accounts.
* **Civil Penalty:** 30,000 penalty units (s 63D). Under corporate penalty multipliers and eSafety regulatory guidelines, maximum court-ordered fines for corporations can reach up to 150,000 penalty units (equivalent to **$54.6 Million AUD**).

### 2.2 Age Verification Restrictions & User Rights (Section 63DB)
* **Prohibition on Mandatory Government/Digital ID:** Platforms are prohibited from collecting government-issued identification documents (e.g., passports, driver licenses) or using accredited Digital ID services under the *Digital ID Act 2024* as a mandatory requirement (s 63DB(1)).
* **Right to Alternative Verification Means:** A platform may only use government ID or accredited Digital ID services if it **simultaneously provides users with reasonable alternative non-government verification means** (s 63DB(2)).
* **Prohibited Data Types:** The Minister may specify additional prohibited data collection types via legislative rules (s 63DA).

### 2.3 Privacy, Consent & Mandatory Data Destruction (Section 63F)
* **Consent Standard:** Any consent to collect verification data must be **voluntary, informed, current, specific, and unambiguous**, with an easily accessible mechanism for withdrawal (s 63F(2)).
* **Mandatory Data Destruction:** Personal information collected for age verification **must be destroyed** immediately after completing the verification process (s 63F(3)(a)).
* **Privacy Act Tie-In:** Failure to destroy verification data constitutes an **interference with privacy** under Section 13 of the *Privacy Act 1988* (Cth) (s 63F(3)(b)), exposing the platform to Privacy Act penalties of up to **$50,000,000 AUD** or 30% of turnover for corporate breaches.

---

## 3. 18+ Content Restriction Framework (Part 9 - Online Content Scheme)

### 3.1 Core Obligation & Class 2 Material
Part 9 regulates online content accessible in Australia to protect minors from adult material.
* **Class 2 Material Definition (Section 107):** Material classified or likely to be classified as **R 18+**, **X 18+**, **Category 1 restricted**, or **Category 2 restricted** under Australia's National Classification Scheme (e.g., commercial pornography, high-impact violent media, R18+ computer games).

### 3.2 Access Control & Restricted Access Systems (Section 108)
* Access to Class 2 material must be secured behind a declared **Restricted Access System** or age-assurance mechanism that verifies the user is 18+.
* **Age-Restricted Material Codes (Phase 2):** Enforceable across eight online industry sectors (hosting, search engines, app distribution, social media core/messaging, RES, DIS, equipment suppliers).

---

## 4. Legal, Regulatory & Commercial Impact Summary

| Regulatory Measure | Trigger / Offence | Maximum Statutory Penalty / Impact | Citation |
| :--- | :--- | :--- | :--- |
| **Minimum Age Non-Compliance** | Failure to take reasonable steps to exclude under-16s from social accounts | 30,000 penalty units (up to $54.6M AUD for corporations) | Section 63D |
| **Prohibited ID Enforcement** | Forcing government ID without offering non-government alternatives | 30,000 penalty units | Section 63DB(1) |
| **Privacy / Retention Failure** | Retaining age verification personal data post-verification | Deemed privacy breach under Privacy Act 1988 (up to $50M AUD / 30% turnover) | Section 63F, Privacy Act s 13 |
| **Standard / Code Breach** | Failing to comply with registered Industry Codes or Standards | Up to 25,000 penalty units ($7.825M AUD) or 5% global turnover | OSA Part 9, DIS/RES Standards |
| **Notice Non-Compliance** | Failing to comply with a Removal Notice, Link Deletion Notice, or Remedial Notice | 500 penalty units per contravention ($782,500 AUD) | Sections 67, 80, 91, 111, 116 |
| **Public Naming & Shaming** | Formal finding of platform non-compliance by eSafety | Statement published on official eSafety Commissioner website | Sections 63J, 118A |
| **App Store De-listing** | Facilitating non-compliant material via app after warnings | App Removal Notice issued to Apple App Store / Google Play Store | Section 128 |
| **Federal Court Service Blocking** | 2+ civil penalty breaches in 12 months creating safety risks | Federal Court order requiring ISP blocking or total cease of service | Section 156 |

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

## 6. Official Statutory & Authority References

* **Online Safety Act 2021 (Cth):** Federal Register of Legislation (Compilation C2024C00852).
* **Part 4A (Social Media Minimum Age):** Sections 63A–63K.
* **Part 9 (Online Content Scheme & Class 2 Material):** Sections 105–158.
* **Privacy Act 1988 (Cth):** Section 13 (Interference with Privacy).
* **Digital ID Act 2024 (Cth):** Accredited Digital ID Framework definitions.
* **eSafety Commissioner Guidance:** Registered Industry Codes & Standards (2024–2026).
