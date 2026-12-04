// Your background and preferences. Everything here comes from
// Aziza's 2026 resume. Edit freely.
//
// `CANDIDATE` is sent to Jev as state (the `candidate` field), so keep it to
// what a hiring manager would read. Work authorization is NOT in it on
// purpose: code handles location and visas (see decide.js).
import { IS_DEMO_VARIANT } from "./env.js";

export const CANDIDATE = {
  summary:
    "Operator with 15+ years building and scaling businesses in high-growth environments: hiring, operations, partnerships, customer success, market expansion and revenue leadership. First hire on the ground for General Assembly in Singapore; scaled it into the company's most profitable market globally and led a ~$20M regional P&L as a player-coach. Now co-founder of an AI and automation consultancy.",
  experience: [
    {
      company: "The Foregrounds",
      title: "Co-Founder (AI and automation consultancy for mid-market firms)",
      dates: "Jan 2024 - present",
      highlights: [
        "Leads client discovery, AI use-case evaluation, solution design and delivery, working with a technical co-founder",
        "Designed and implemented AI-enabled workflows and automation that reduced operational overhead",
        "Grew the business to a six-figure annualized revenue run rate",
      ],
    },
    {
      company: "General Assembly (tech skills education)",
      title: "Vice President APAC; Managing Director Asia; Regional Director Singapore",
      dates: "Jul 2015 - Feb 2022",
      highlights: [
        "First hire in Singapore; scaled the market into the most profitable of 30+ markets globally",
        "Owned a ~$20M regional P&L with sustained year-on-year growth; reported forecasts to a US-based C-suite",
        "Built and led a 40+ person team across sales, marketing, operations and customer success (employee NPS 83)",
        "Closed multi-year, multi-million-dollar contracts with government agencies; grew a flagship government partnership from $1.8M to $6M per engagement over six cycles",
        "Managed rollout, training, adoption and success tracking for a $2M enterprise engagement with one of Thailand's largest conglomerates",
        "Led new product launches, regional expansions and joint ventures across Southeast Asia",
        "Built senior relationships across government, enterprise, startups and tech; spokesperson and panel moderator across APAC",
        "Ran operations for the region: built headcount and financial forecasts, FP&A, supported new office searches, and negotiated vendor and partner agreements",
        "Ran hiring end to end (sourcing, interviewing, onboarding) and people operations while managing the team",
      ],
    },
    {
      company: "ACCA (professional accountancy body)",
      title: "Engagement Manager, Emerging Markets Asia",
      dates: "Dec 2012 - Jun 2015",
      highlights: [
        "Partnership development and market expansion with governments, development agencies, education providers and employers",
        "Structured market assessments across 50+ countries in LATAM, MENA and APAC",
        "Helped launch offices and local teams in Indonesia, Myanmar and Nepal",
      ],
    },
    {
      company: "Freelance (client: SAP APAC marketing)",
      title: "B2B Marketing & Content Strategy",
      dates: "Mar 2012 - Oct 2012",
      highlights: ["B2B marketing and customer thought leadership for SaaS products"],
    },
    {
      company: "Terrapinn",
      title: "Project Manager, Enterprise Team, APAC",
      dates: "Jun 2010 - Feb 2012",
      highlights: [
        "Launched and scaled C-suite enterprise events across APAC; ~$1.7M annual revenue portfolio at >60% profitability",
      ],
    },
  ],
  // Experience across roles (from Aziza, Dec 2026; not tied to one employer on the resume).
  cross_role_experience: [
    "Startup experience: first hire for General Assembly in Singapore, and co-founder of an AI and automation consultancy",
    "Built playbooks for market launches, operations and new ventures",
    "Uses software and AI to automate recurring manual work and fix operational bottlenecks",
    "Managed P&Ls and FP&A",
  ],
  // Working style. The first three are Aziza's own words; the rest are drawn from her track record.
  strengths: [
    "Takes complete ownership of outcomes",
    "Communicates clearly with every audience, from teams to C-suite and government",
    "Builds practical systems and processes that teams actually use",
    "Builds from zero in ambiguous, fast-changing environments",
    "Leads cross-functional teams as a player-coach",
    "Builds long-term trust with senior stakeholders",
  ],
  ...(IS_DEMO_VARIANT ? { motivation: "Cares about mission-driven companies and wants to help build them" } : {}),
  education: [
    "Bachelor of Business Management, Major in Finance (RMIT University), 2010",
    "General Assembly courses: Product Management (2022), Digital Marketing (2022)",
  ],
};

// Proof points: Jev checks each one against a role to find your strongest angles.
export const PROOF_POINTS = [
  "Scaled General Assembly Singapore from first hire to the most profitable of 30+ markets",
  "Owned a ~$20M regional P&L with year-on-year growth",
  "Built and led a 40+ person team across sales, marketing, operations and customer success",
  "Grew a government partnership from $1.8M to $6M per engagement over six cycles",
  "Ran rollout, training and adoption for a $2M enterprise customer, leading to renewal",
  "Launched new products, regional expansions and joint ventures across Southeast Asia",
  "Co-founded an AI and automation consultancy; designs and ships AI workflows for clients",
  "Launched offices and local teams in Indonesia, Myanmar and Nepal",
  "Senior relationships with governments, enterprises, founders and policymakers across APAC",
  "Ran regional operations: headcount and financial forecasts, FP&A, office expansion, and vendor and partner agreements",
  "Hired, onboarded and managed teams end to end, including people operations",
  "Built playbooks for market launches, operations and new ventures",
  "Automated recurring manual work with software and AI to remove operational bottlenecks",
];

// Short names for the proof points above, in the same order. Jev sees these
// names when it picks the best example for a prep tip, so keep them descriptive.
export const PROOF_KEYS = [
  "scaled_ga_singapore", "regional_pnl", "built_40_person_team", "government_partnership",
  "enterprise_rollout", "southeast_asia_launches", "ai_consultancy", "new_country_offices",
  "senior_relationships", "regional_operations", "hiring_and_people_ops", "launch_playbooks", "ai_automation",
];
if (PROOF_KEYS.length !== PROOF_POINTS.length) throw new Error("PROOF_KEYS must match PROOF_POINTS one to one");

// Your preferences. Code (not Jev) applies these.
export const PREFS = {
  // Location answers that count as acceptable. Keys match the location questions.
  acceptableLocations: [
    "sf", "nyc", "singapore", "us_remote", "global_remote",
  ],
  // Locations that need US work authorization.
  usOnlyLocations: ["sf", "nyc", "us_remote"],
  // Your level: 3 = head of function / director, 4 = VP / GM. Roles at 2.5+ are a level match.
  minSeniority: 2.5,
};

// Short labels shown in the UI.
export const PROFILE_FACTS = {
  name: "Aziza",
  headline: "GTM, partnerships & market-expansion operator · 15+ yrs · ex-VP APAC, General Assembly",
  workAuth: [
    "Singapore citizen",
  ],
  locations: ["Singapore", "SF Bay Area (in person)", "New York (in person)", "US remote", "North America remote", "Fully distributed"],
};
