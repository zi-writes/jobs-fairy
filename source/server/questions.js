// Every question Jev is asked lives in this file, with its wording, options
// and levels. Jev makes judgments; decide.js turns them into verdicts.
//
// State shapes:
//   fit / triage: { candidate, role: { title, company, location, posting } }
//   company scan: { candidate, company: { name, description, facts } }

import { IS_DEMO_VARIANT } from "./env.js";

const noul = (instructions, criteria) => ({ type: "noul", instructions, ...(criteria ? { criteria } : {}) });
const choice = (instructions, criteria) => ({ type: "choice", instructions, criteria });
const score = (instructions, criteria) => ({ type: "score", instructions, criteria });

// ---------- Role-level judgments ----------

export const FUNCTIONS = {
  partnerships_and_alliances: "Building and managing relationships with partners, resellers, platforms, governments or alliances",
  customer_success_and_account_management: "Onboarding, adoption, retention and expansion of existing customers",
  sales_and_business_development: "Finding and closing new customers or deals",
  gtm_strategy_and_revenue_operations: "Go-to-market strategy, planning, pricing or revenue operations",
  market_expansion_or_country_leadership: "Launching or running the business in a new country, region or market, including general manager roles",
  new_ventures_and_launch_playbooks: "Starting new business lines or ventures inside a company and writing the playbooks to launch and scale them",
  marketing_community_and_events: "Marketing, community building, developer or user communities, events",
  business_operations_and_planning: "Running how the company operates: headcount and budget planning, vendors and contracts, offices, internal processes and fixing operational bottlenecks",
  finance_planning_and_pnl: "Financial planning and analysis, forecasting, or owning a P&L",
  people_operations_and_hiring: "Hiring, onboarding, building teams and running people operations",
  process_automation_and_ai_enablement: "Automating recurring manual work and rolling out software and AI tools inside a company",
  programs_and_special_projects: "Running programs or cross-functional initiatives across teams",
  chief_of_staff_or_founders_office: "Chief of staff, founder's office or strategic projects for an executive",
  education_training_and_enablement: "Teaching, training, enablement or learning programs",
  product_management: "Owning a product's roadmap and working with engineers to build it",
  engineering_or_research: "Writing software, building models, or scientific or ML research",
  data_and_analytics: "Analysing data, building dashboards or data science",
  design: "Product, brand or visual design",
  accounting_legal_or_compliance: "Accounting, tax, legal, or regulatory compliance",
};

// Functions you have done before. Code uses this list.
export const MY_FUNCTIONS = [
  "partnerships_and_alliances",
  "customer_success_and_account_management",
  "sales_and_business_development",
  "gtm_strategy_and_revenue_operations",
  "market_expansion_or_country_leadership",
  "new_ventures_and_launch_playbooks",
  "marketing_community_and_events",
  "business_operations_and_planning",
  "finance_planning_and_pnl",
  "people_operations_and_hiring",
  "process_automation_and_ai_enablement",
  "programs_and_special_projects",
  "chief_of_staff_or_founders_office",
  "education_training_and_enablement",
];

export const LOCATION_QUESTIONS = {
  loc_sf: noul("Can the person hired for `role` work from the San Francisco Bay Area, in office, hybrid or remote?", {
    true: "The posting lists San Francisco, the Bay Area or a nearby city as a location, or allows remote work from anywhere in the US",
    false: "The posting only lists locations outside the Bay Area, or remote work restricted to other places",
  }),
  loc_nyc: noul("Can the person hired for `role` work from New York City, in office, hybrid or remote?", {
    true: "The posting lists New York as a location, or allows remote work from anywhere in the US",
    false: "The posting only lists locations outside New York, or remote work restricted to other places",
  }),
  loc_singapore: noul("Can the person hired for `role` work from Singapore?", {
    true: "The posting lists Singapore as a location, or allows remote work from anywhere in Asia-Pacific or the world",
    false: "The posting lists only locations outside Singapore, or remote work restricted to other regions",
  }),
  us_remote: noul("Is `role` fully remote for people living anywhere in the United States?", {
    true: "The posting says the role is remote within the US, or remote with no country restriction",
    false: "The posting requires working from an office or a specific city, or restricts remote work to other countries",
  }),
  global_remote: noul("Is `role` open to remote work from any country?", {
    true: "The posting says the team is fully distributed or the role can be done from anywhere in the world",
    false: "The posting names an office, a country or a region the person must be in",
  }),
};

export const ROLE_QUESTIONS = {
  function: choice("What kind of work is the main job of `role`?", FUNCTIONS),
  core_match: score("How closely does the main work of `role` match work `candidate` has done before?", [
    "`candidate` has never done this kind of work",
    "`candidate` has done adjacent work that shares some skills with this role",
    "`candidate` has done this kind of work as part of a broader job",
    "`candidate` has done this exact kind of work as a main responsibility",
  ]),
  domain_match: score("How familiar is `candidate` with the customers and market that `role` serves?", [
    "The customers and market are new to `candidate`",
    "`candidate` has worked near this market, for example with similar buyers in a different industry",
    "`candidate` has sold to or served these kinds of customers before",
  ]),
  seniority: score("What level of seniority is `role` hiring for?", [
    "Entry level or early career, a few years of experience",
    "Mid-level individual contributor",
    "Senior individual contributor or team lead",
    "Head of a function or director, owning a team or a whole area",
    "Vice president, general manager of a country or region, or executive",
  ]),
  technical_depth: score("How much hands-on technical skill does `role` need day to day?", [
    "The work is about people, deals, programs or operations; business tools are enough",
    "The person explains technical concepts to customers or partners but does not build anything",
    "The person regularly does hands-on technical work, such as writing SQL, configuring APIs and integrations, or building automations",
    "The person writes production code, builds models, or does research as the main job",
  ]),
  manages_people: noul("Does `role` include managing a team of direct reports?"),
  // Titles can understate scope at flat, early-stage companies.
  owns_area: noul("Will the person hired for `role` own a whole area of the business end to end?", {
    true: "The posting gives the person ownership of a function, region, program or set of operations, with room to decide how it runs",
    false: "The person supports others or works on a narrow, defined slice of the work",
  }),
  customer_facing: noul("Does the person hired for `role` spend most of their time working directly with customers or partners?", {
    true: "The person sells to, supports, or manages relationships with customers or partners",
    false: "The work is mostly internal: operations, finance, people, planning or projects for the company's own teams",
  }),
  no_sponsorship: noul("Does `role.posting` say the company will not sponsor work visas?", {
    true: "The posting says visa sponsorship is not available, or that applicants must already be authorized to work without sponsorship",
    false: "The posting says nothing about visas, or says sponsorship is available",
  }),
  hiring_manager: choice("Who is most likely the hiring manager for `role`?", {
    founder_or_ceo: "A founder or the CEO",
    head_of_partnerships: "The head of partnerships, alliances or business development",
    head_of_sales_or_cro: "The head of sales or chief revenue officer",
    head_of_customer_success: "The head of customer success or customer experience",
    coo_or_head_of_operations: "The COO or head of business operations",
    head_of_marketing: "The head of marketing, community or growth",
    cfo_or_head_of_finance: "The CFO or head of finance",
    head_of_people: "The head of people or HR",
    country_or_regional_gm: "A country or regional general manager",
    head_of_product_or_engineering: "A product or engineering leader",
  }),
  ...LOCATION_QUESTIONS,
};

// Short version used for the daily triage pass over many roles.
export const TRIAGE_QUESTIONS = {
  function: ROLE_QUESTIONS.function,
  core_match: ROLE_QUESTIONS.core_match,
  seniority: ROLE_QUESTIONS.seniority,
  technical_depth: ROLE_QUESTIONS.technical_depth,
  no_sponsorship: ROLE_QUESTIONS.no_sponsorship,
  ...LOCATION_QUESTIONS,
};

// ---------- Per-line judgments (one set per line of the posting) ----------

export const GAP_OPTIONS = {
  learn_in_weeks:
    "A few weeks of focused study or a small project would get there, for example basic SQL, a specific CRM or tool, or a new industry's vocabulary",
  learn_in_months:
    "It takes several months of practice or on-the-job exposure, for example becoming fluent in a complex technical product or a regulated domain",
  needs_years_or_credential:
    "It takes years of specific experience or a formal credential, for example a computer science degree, a license, or five years as a software engineer",
  // Public demo only for now: motivation and fit aren't skills to learn.
  ...(IS_DEMO_VARIANT ? {
    explore_in_interviews:
      "It is about motivation, values or interest in this company, which a person shows in their application and interviews rather than learns",
  } : {}),
};

export function lineQuestions(i, line, heading) {
  const ctx = heading ? { section: heading, line } : { line };
  return {
    [`req_${i}`]: noul(
      { question: "Is this line from `role.posting` something the employer wants applicants to have, such as a skill, experience, credential or trait?", ...ctx },
      {
        true: "The line describes the person they want: skills, years of experience, background, education or traits",
        false: "The line describes job duties, the company or its values and culture, benefits, pay, or legal boilerplate",
      }
    ),
    [`must_${i}`]: noul(
      { question: "Does `role.posting` present this line as a must-have?", ...ctx },
      {
        true: "It is listed as required, under minimum or basic qualifications, or under 'you have'",
        false: "It is described as preferred, a bonus, a plus, or nice to have",
      }
    ),
    [`meets_${i}`]: noul(
      { question: "Does `candidate` show clear evidence of having what this line asks for?", ...ctx },
      {
        true: "Something specific in `candidate` demonstrates it",
        false: "Nothing in `candidate` demonstrates it, or the closest experience is only loosely related",
      }
    ),
    [`gap_${i}`]: choice(
      { question: "How long would it take someone with `candidate`'s background to gain what this line asks for?", ...ctx },
      GAP_OPTIONS
    ),
  };
}

export function proofPointQuestions(points) {
  const q = {};
  points.forEach((p, i) => {
    q[`angle_${i}`] = noul(
      { question: "Would this accomplishment from `candidate` be strong evidence for the hiring manager of `role`?", accomplishment: p },
      {
        true: "It shows the hiring manager that `candidate` has done the core work of `role` well",
        false: "It is impressive but unrelated to what `role` needs",
      }
    );
  });
  return q;
}

// ---------- How to apply: prep tips ----------
// Jev doesn't write advice; it picks from this library. Edit or add tips freely.
// `outreach` tips show under "Who to reach out to" instead of "Prepare".

export const TIPS = {
  built_system: { text: "Bring one concrete example of a system or process you built that other people still use" },
  structured_problem: { text: "Prepare a two-minute story: a messy, unfamiliar problem, your recommendation, and how you saw it through" },
  numbers_ready: { text: "Have your key numbers ready: P&L size, growth, team size and deal sizes" },
  use_product: { text: "Use the company's product before applying and mention something specific you built or noticed" },
  mission_why_now: { text: "Write two sentences on why this company's mission matters to you right now" },
  work_sample: { text: "Offer a small work sample, such as a 30/60/90-day plan or an operating cadence for the role" },
  customer_story: { text: "Prepare a story about a customer or partner you won, kept or grew" },
  tools_fluency: { text: "Brush up on the tools the posting names, such as SQL, a CRM or spreadsheets" },
  regional_view: { text: "Bring a point of view on the region or market the role covers" },
  ai_workflows: { text: "Show one concrete example of how you use AI tools in your own work" },
  short_note: { text: "Send a short, specific note to the hiring manager that leads with your top angle, instead of relying on the form alone", outreach: true },
  warm_intro: { text: "Look for a mutual connection who can introduce you to the team", outreach: true },
};

export function tipQuestions(proofKeys, proofPoints) {
  const examples = Object.fromEntries(proofKeys.map((k, i) => [k, proofPoints[i]]));
  const q = {};
  for (const [k, tip] of Object.entries(TIPS)) {
    q[`tip_${k}`] = noul(
      { question: "Would this preparation step help `candidate` stand out when applying for `role`?", step: tip.text },
      {
        true: "A hiring manager for this role would notice and value it",
        false: "It is generic for this role, or not relevant to what this role needs",
      }
    );
    // Asked for every tip; code only reads it for the tips it shows.
    if (!tip.outreach) {
      q[`tipex_${k}`] = choice(
        { question: "Which of `candidate`'s accomplishments is the best example to use for this preparation step, for `role`?", step: tip.text },
        examples
      );
    }
  }
  return q;
}

// ---------- Company-level judgments (Lenny 100 / Next 50) ----------

export const COMPANY_QUESTIONS = {
  market_familiarity: score("How familiar is `candidate` with the customers `company` sells to?", [
    "The customers are new to `candidate`, for example researchers, defense agencies or consumers of a niche product",
    "`candidate` has worked with similar buyers in a different industry",
    "`candidate` has sold to or served these customers directly, for example enterprises, governments, educators or startups",
  ]),
  needs_partnerships: noul("Is `company` likely to need someone to build partnerships or a partner ecosystem in the next year?"),
  needs_expansion: noul("Is `company` likely to expand into new countries or regions in the next year?"),
  needs_customer_success: noul("Does `company` sell to businesses or governments that need hands-on onboarding and account management?"),
  needs_operations: noul("Is `company` likely to need someone to scale its operations, planning and hiring in the next year?"),
  apac_relevant: noul("Would experience in Singapore and Southeast Asia be useful to `company`?"),
};

export function companyRoleQuestions(roles) {
  const q = {};
  roles.forEach((r, i) => {
    q[`role_${i}`] = noul(
      { question: "Has `candidate` done the kind of work this job involves?", job_title: r.title, team: r.department || undefined },
      {
        true: "`candidate`'s past roles include this kind of work",
        false: "This job needs a different skill set, such as engineering, research, design or accounting",
      }
    );
  });
  return q;
}
