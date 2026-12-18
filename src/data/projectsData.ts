import { Project } from '../types';

export const projectsData: Project[] = [
  {
    id: 'aela',
    title: 'Aela',
    subtitle: 'Windows 10/11 Desktop AI Assistant & Voice Companion',
    category: 'ai',
    categoryLabel: 'Desktop AI System',
    badge: 'Flagship Case Study',
    status: 'Active Development',
    featured: true,
    summary:
      'A personal Python-based desktop AI assistant built separately from this portfolio for Windows 10 and Windows 11 — designed for conversational voice and text interaction, persistent user memory, system-tray access, and desktop workflow integrations.',
    url: 'https://github.com/Jethrowhiz',
    repoLabel: 'GitHub Profile',
    metrics: [
      { label: 'Target OS', value: 'Windows 10 & 11' },
      { label: 'Core Engine', value: 'Python & FastAPI' },
      { label: 'Desktop Shell', value: 'Electron & React' },
      { label: 'Status', value: 'Active Development' },
    ],
    tech: ['Python', 'FastAPI', 'React', 'Electron', 'Node.js', 'WebSockets'],
    features: [
      'Voice and text conversation interface designed around an unobtrusive desktop companion widget',
      'Persistent user memory layer intended to retain context across ongoing desktop sessions',
      'System tray integration and quick session activation for everyday Windows workflows',
      'Modular tool and integration routing for application interaction and up-to-date lookups',
    ],
    caseStudy: {
      problem:
        'Switching between multiple browser tabs, chat windows, and desktop utilities interrupts focus when working on Windows. Most browser chatbots lack persistent local session flow, native tray availability, and cohesive voice interaction.',
      motivation:
        'I wanted a dedicated desktop engineering project where AI assistance lives directly inside the Windows workflow — combining voice interaction, persistent session memory, and modular Python backend tooling rather than wrapping a stateless web prompt.',
      contribution:
        'Designed and implemented the Python backend orchestration, real-time WebSocket session flow, persistent memory structure, and floating React/Electron desktop companion interface — while keeping any web portfolio assistant strictly stateless and isolated.',
      architecture: [
        'Python / FastAPI orchestration layer managing conversational sessions, tool dispatch, and async audio/text pipelines',
        'Persistent user memory module storing user-scoped context separate from transient conversation turns',
        'Electron & React desktop client providing a compact floating widget, waveform feedback, and Windows system-tray integration',
        'Strict separation between private desktop capabilities and the public website assistant hosted on /api/aela-chat',
      ],
      decisions: [
        'Separated the Python backend from the Electron/React presentation shell over local WebSocket/HTTP APIs so UI frames stay responsive during audio capture and model inference.',
        'Built an explicit distinction between the private Windows desktop app and the public web portfolio assistant so visitors never touch desktop controls, private memory, or credentials.',
      ],
      challenges: [
        {
          challenge: 'Keeping voice/session state synchronized between a compact floating window and background system tray controls on Windows.',
          resolution:
            'Structured explicit connection lifecycle states (idle, listening, responding, disconnected) driven from the backend session loop so UI controls reflect actual session status.',
        },
        {
          challenge: 'Handling slow or rate-limited upstream model responses without freezing the assistant interface.',
          resolution:
            'Used asynchronous request handling, bounded timeouts, and clear fallback/error messaging instead of blocking the interface thread.',
        },
      ],
      technicalInterest:
        'Demonstrates cross-runtime systems engineering combining Python asyncio/FastAPI services, Windows desktop integration via Electron, real-time WebSocket state management, and strict security isolation boundaries.',
    },
    codeSnippet: `# Conceptual async voice/text session loop for desktop orchestration
class AelaSessionOrchestrator:
    def __init__(self, memory_store, tool_router):
        self.memory_store = memory_store
        self.tool_router = tool_router

    async def handle_turn(self, user_input: str, session_id: str) -> str:
        context = await self.memory_store.fetch_relevant(session_id)
        decision = await self.tool_router.plan_or_reply(user_input, context=context)
        if decision.requires_tool:
            tool_result = await self.tool_router.execute(decision.tool_call)
            return await self.tool_router.synthesize(user_input, tool_result)
        return decision.reply`,
    mockupImg: '/assets/images/project-whiz-ai.png',
    mockupCaption: 'Desktop floating voice widget interface prototype (prior to renaming project to Aela)',
  },
  {
    id: 'nutrilens',
    title: 'NutriLens AI',
    subtitle: 'AI-Powered Food Label Scanner & Nutritional Analyzer',
    category: 'ai',
    categoryLabel: 'AI Web Application',
    badge: 'Computer Vision & AI',
    status: 'Prototype',
    featured: true,
    summary:
      'A full-stack nutrition intelligence web application that parses packaged food ingredient labels, highlights potential allergens and additives, and presents structured nutritional guidance in a clean interface.',
    url: 'https://github.com/Jethrowhiz',
    repoLabel: 'GitHub Profile',
    metrics: [
      { label: 'Backend', value: 'Python & FastAPI' },
      { label: 'Frontend', value: 'React & TypeScript' },
      { label: 'Pipeline', value: 'OCR & Vision API' },
      { label: 'Status', value: 'Prototype' },
    ],
    tech: ['Python', 'FastAPI', 'React', 'TypeScript', 'Tailwind CSS'],
    features: [
      'Structured food label ingestion workflow combining OCR extraction with ingredient breakdown',
      'Allergen, additive, and sugar/fat flagging tailored against dietary considerations',
      'Responsive React + TypeScript interface translating dense label data into readable summaries',
      'Typed FastAPI endpoint contract separating image processing from UI rendering',
    ],
    caseStudy: {
      problem:
        'Packaged food ingredient lists and nutrition tables use inconsistent formatting, small print, and unfamiliar chemical names, making it difficult for shoppers to quickly check allergens or nutritional quality.',
      contribution:
        'Built the end-to-end architecture: FastAPI backend upload/analysis API, prompt-structured vision/OCR extraction workflow, and typed React + TypeScript frontend for inspecting scanned breakdowns.',
      architecture: [
        'FastAPI multipart image upload and validation endpoint',
        'Multimodal vision/OCR extraction stage normalizing ingredients and macronutrients into typed JSON',
        'Ingredient evaluation layer flagging common allergens and additives against user preferences',
        'React + TypeScript client rendering clear category badges and macro breakdowns',
      ],
      challenges: [
        {
          challenge: 'Real product labels vary widely in lighting, curvature, and formatting, leading to noisy raw OCR text.',
          resolution:
            'Structured extraction schemas in FastAPI to normalize ingredient tokens and handle missing/uncertain fields safely without crashing the UI.',
        },
      ],
    },
    codeSnippet: `# FastAPI endpoint pipeline for food label extraction
@app.post("/api/v1/scan")
async def analyze_food_label(image: UploadFile = File(...)):
    img_bytes = await image.read()
    ocr_data = await vision_engine.extract_nutrition_facts(img_bytes)
    insights = await nutrition_analyzer.evaluate_ingredients(
        ingredients=ocr_data.ingredients,
        user_allergies=current_user.allergens,
    )
    return {
        "product": ocr_data.product_name,
        "macros": ocr_data.macros,
        "alerts": insights.allergen_warnings,
    }`,
    mockupImg: '/assets/images/project-nutrilens.png',
    mockupCaption: 'NutriLens AI application concept screen',
  },
  {
    id: 'taskmint',
    title: 'Taskmint',
    subtitle: 'Decentralized Escrow Bounty Protocol on Stacks',
    category: 'web3',
    categoryLabel: 'Web3 Protocol',
    badge: 'Blockchain & Smart Contracts',
    status: 'In Development',
    featured: true,
    summary:
      'A decentralized task bounty protocol on the Stacks blockchain where task creators fund STX into a Clarity escrow contract and contributors earn direct on-chain payouts upon approval.',
    url: 'https://github.com/Jethrowhiz',
    repoLabel: 'GitHub Profile',
    metrics: [
      { label: 'Network', value: 'Stacks Blockchain' },
      { label: 'Contract', value: 'Clarity Escrow' },
      { label: 'Wallets', value: 'Hiro, Xverse, Leather' },
      { label: 'Frontend', value: 'React & TypeScript' },
    ],
    tech: ['React', 'TypeScript', 'Stacks', 'Clarity', 'Tailwind CSS'],
    features: [
      'Clarity smart contract holding task bounty funds in contract escrow prior to payout',
      'Authorization checks ensuring only the bounty creator can release funds to an approved worker',
      'Non-custodial wallet connection flow built for Stacks wallets (Hiro, Xverse, Leather)',
      'Typed frontend state for creating bounties, submitting proof of work, and inspecting settlement',
    ],
    caseStudy: {
      problem:
        'Cross-border micro-bounties often suffer from delayed settlements, manual payment disputes, and high platform intermediary fees.',
      contribution:
        'Authored the Clarity escrow smart contract logic (create-bounty and release-bounty) alongside the React + TypeScript bounty workflow and wallet integration layer.',
      architecture: [
        'Clarity smart contract storing bounty creator, escrowed STX amount, assigned worker, and completion status',
        'Contract-held STX transfer guards preventing double-payout or unauthorized release',
        'React + TypeScript frontend integrating Stacks wallet signing for bounty lifecycle actions',
      ],
      challenges: [
        {
          challenge: 'Preventing replay payouts or unauthorized reward claims on-chain.',
          resolution:
            'Enforced strict creator (tx-sender) authorization checks and completion-state guards prior to executing STX escrow transfers.',
        },
      ],
    },
    codeSnippet: `;; Taskmint Bounty Escrow Protocol (Clarity Smart Contract)
(define-constant err-not-authorized (err u100))
(define-constant err-already-completed (err u101))

(define-map Bounties
  { bounty-id: uint }
  {
    creator: principal,
    reward-stx: uint,
    worker: (optional principal),
    is-completed: bool
  }
)

(define-public (create-bounty (bounty-id uint) (reward uint))
  (begin
    (try! (stx-transfer? reward tx-sender (as-contract tx-sender)))
    (map-set Bounties { bounty-id: bounty-id }
      { creator: tx-sender, reward-stx: reward, worker: none, is-completed: false }
    )
    (ok true)
  )
)

(define-public (release-bounty (bounty-id uint) (worker principal))
  (let ((bounty (unwrap! (map-get? Bounties { bounty-id: bounty-id }) (err u404))))
    (asserts! (is-eq tx-sender (get creator bounty)) err-not-authorized)
    (asserts! (not (get is-completed bounty)) err-already-completed)
    (try! (as-contract (stx-transfer? (get reward-stx bounty) tx-sender worker)))
    (map-set Bounties { bounty-id: bounty-id }
      (merge bounty { worker: (some worker), is-completed: true })
    )
    (ok true)
  )
)`,
    mockupImg: '/assets/images/project-taskmint.png',
    mockupCaption: 'Taskmint decentralized bounty interface',
  },
];
