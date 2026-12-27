//! The assistant-led setup dialogue for the AClinte home panel.
//!
//! Everything here is local, deterministic and free: the questions, the parsing
//! of short answers, the version check against the real list, the summary and the
//! install plan. The paid provider is only consulted for a free-form answer that
//! matches nothing known (`Turn::ask_ai`), and the flow still finishes from local
//! logic when that provider is unavailable.
//!
//! The UI owns the transcript and the text boxes; this module owns the
//! conversation. Every user-facing string is an i18n key (`oneclient.ai_setup.*`),
//! never a literal, so the Arabic switch can carry it later.

/// One question, exactly one per turn.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    pub key: &'static str,
    pub args: Vec<String>,
}

/// The plan the assistant shows before anything is installed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Summary {
    pub version: String,
    pub kind: String,
    pub size: String,
    /// Ordered plan steps as (i18n key, args). Step 4 (undo) is only present when
    /// the install path can really undo itself.
    pub steps: Vec<(&'static str, Vec<String>)>,
    pub undo: bool,
}

/// What the assistant says back after an answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Turn {
    /// Short acknowledgement of the previous answer, if any.
    pub ack: Option<(&'static str, Vec<String>)>,
    /// The single question this turn ends with. `None` only on the summary turn.
    pub question: Option<Question>,
    /// Set when the summary is on screen and only a yes/no is expected.
    pub summary: Option<Summary>,
    /// Free-form text that should be sent to the AI proxy, because it matched
    /// nothing local. The flow waits for the answer but never depends on it.
    pub ask_ai: Option<String>,
    /// Set once the user said yes to the summary: the launcher may install.
    pub accepted: bool,
}

impl Turn {
    fn ask(key: &'static str) -> Self {
        Self {
            ack: None,
            question: Some(Question {
                key,
                args: Vec::new(),
            }),
            summary: None,
            ask_ai: None,
            accepted: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Survival,
    Rpg,
    PerformanceOnly,
    SpecificMods,
}

impl Kind {
    fn key(self) -> &'static str {
        match self {
            Self::Survival => "oneclient.ai_setup.kind.survival",
            Self::Rpg => "oneclient.ai_setup.kind.rpg",
            Self::PerformanceOnly => "oneclient.ai_setup.kind.performance",
            Self::SpecificMods => "oneclient.ai_setup.kind.specific",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Size {
    Light,
    Medium,
    Many,
}

impl Size {
    fn key(self) -> &'static str {
        match self {
            Self::Light => "oneclient.ai_setup.size.light",
            Self::Medium => "oneclient.ai_setup.size.medium",
            Self::Many => "oneclient.ai_setup.size.many",
        }
    }

    fn approx(self) -> u32 {
        match self {
            Self::Light => 10,
            Self::Medium => 25,
            Self::Many => 50,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    Version,
    Kind,
    Size,
    Confirm,
    Accepted,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Answers {
    pub version: Option<String>,
    pub kind: Option<Kind>,
    /// The player's own words when the kind did not match a known choice.
    pub kind_free: Option<String>,
    pub size: Option<Size>,
}

/// Everything the dialogue needs to know about the outside world.
pub struct Ctx<'a> {
    /// Real, installable versions, newest first.
    pub versions: &'a [String],
    /// Whether the install path can really undo everything it does. When false the
    /// summary does not promise an undo button.
    pub undo_supported: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AiSetup {
    pub step: Step,
    pub answers: Answers,
    /// How many times we have asked for a clarification, so a player who types
    /// nonsense twice is not asked the same question a third time.
    clarify: u8,
    /// Copied from `Ctx` on every submit; decides whether the summary may promise undo.
    undo_supported: bool,
}

impl Default for AiSetup {
    fn default() -> Self {
        Self::new()
    }
}

impl AiSetup {
    #[must_use]
    pub fn new() -> Self {
        Self {
            step: Step::Version,
            answers: Answers::default(),
            clarify: 0,
            undo_supported: false,
        }
    }

    /// The opening turn: one short line, then the version question.
    #[must_use]
    pub fn opening(&self) -> Turn {
        Turn::ask("oneclient.ai_setup.q.version")
    }

    /// Feed one answer and get the next turn.
    pub fn submit(&mut self, input: &str, ctx: &Ctx<'_>) -> Turn {
        let text = input.trim();
        self.undo_supported = ctx.undo_supported;
        match self.step {
            Step::Version => self.submit_version(text, ctx),
            Step::Kind => self.submit_kind(text),
            Step::Size => self.submit_size(text),
            Step::Confirm => self.submit_confirm(text, ctx),
            Step::Accepted => Turn::ask("oneclient.ai_setup.q.version"),
        }
    }

    fn submit_version(&mut self, text: &str, ctx: &Ctx<'_>) -> Turn {
        if is_pick_for_me(text) {
            let newest = ctx
                .versions
                .first()
                .cloned()
                .unwrap_or_else(|| "26.4.1".to_owned());
            self.answers.version = Some(newest.clone());
            self.step = Step::Kind;
            self.clarify = 0;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.version_picked", vec![newest])),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.kind",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }

        let cleaned = clean_version(text);
        if let Some(exact) = ctx.versions.iter().find(|v| clean_version(v) == cleaned) {
            self.answers.version = Some(exact.clone());
            self.step = Step::Kind;
            self.clarify = 0;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.version", vec![exact.clone()])),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.kind",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }

        // Not a version at all (no digits): clarify once, then pick the newest so
        // the conversation cannot get stuck on this question.
        if !cleaned.chars().any(|c| c.is_ascii_digit()) {
            if self.clarify == 0 {
                self.clarify = 1;
                return Turn {
                    ack: Some(("oneclient.ai_setup.ack.version_unclear", Vec::new())),
                    question: Some(Question {
                        key: "oneclient.ai_setup.q.version",
                        args: Vec::new(),
                    }),
                    summary: None,
                    ask_ai: None,
                    accepted: false,
                };
            }
            let newest = ctx
                .versions
                .first()
                .cloned()
                .unwrap_or_else(|| "26.4.1".to_owned());
            self.answers.version = Some(newest.clone());
            self.step = Step::Kind;
            self.clarify = 0;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.version_picked", vec![newest])),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.kind",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }

        // A version that does not exist: say so and offer the nearest real ones.
        let near = nearest_versions(&cleaned, ctx.versions, 2);
        if near.is_empty() {
            return Turn {
                ack: Some((
                    "oneclient.ai_setup.ack.version_unknown_no_list",
                    vec![text.to_owned()],
                )),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.version",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }
        let mut args = vec![text.to_owned()];
        args.extend(near.iter().cloned());
        Turn {
            ack: Some(("oneclient.ai_setup.ack.version_unknown", args)),
            question: Some(Question {
                key: "oneclient.ai_setup.q.version_which",
                args: near,
            }),
            summary: None,
            ask_ai: None,
            accepted: false,
        }
    }

    fn submit_kind(&mut self, text: &str) -> Turn {
        if let Some(kind) = parse_kind(text) {
            self.answers.kind = Some(kind);
            self.answers.kind_free = None;
            self.step = Step::Size;
            self.clarify = 0;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.kind", vec![kind.key().to_owned()])),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.size",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }

        // Unknown: one clarifying question, then the AI, then a local default.
        if self.clarify == 0 {
            self.clarify = 1;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.kind_unclear", Vec::new())),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.kind",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }

        // Second time: keep their words, ask the AI in the background, and move on
        // with a safe default so the flow never stalls mid-question.
        self.answers.kind_free = Some(text.to_owned());
        self.answers.kind = Some(Kind::Survival);
        self.step = Step::Size;
        self.clarify = 0;
        Turn {
            ack: Some(("oneclient.ai_setup.ack.kind_free", vec![text.to_owned()])),
            question: Some(Question {
                key: "oneclient.ai_setup.q.size",
                args: Vec::new(),
            }),
            summary: None,
            ask_ai: Some(text.to_owned()),
            accepted: false,
        }
    }

    fn submit_size(&mut self, text: &str) -> Turn {
        let Some(size) = parse_size(text) else {
            if self.clarify == 0 {
                self.clarify = 1;
                return Turn {
                    ack: Some(("oneclient.ai_setup.ack.size_unclear", Vec::new())),
                    question: Some(Question {
                        key: "oneclient.ai_setup.q.size",
                        args: Vec::new(),
                    }),
                    summary: None,
                    ask_ai: None,
                    accepted: false,
                };
            }
            // Never stall: default to medium and show the summary.
            self.answers.size = Some(Size::Medium);
            self.step = Step::Confirm;
            self.clarify = 0;
            return self.summary_turn(false);
        };
        self.answers.size = Some(size);
        self.step = Step::Confirm;
        self.clarify = 0;
        self.summary_turn(false)
    }

    fn submit_confirm(&mut self, text: &str, ctx: &Ctx<'_>) -> Turn {
        if is_yes(text) {
            self.step = Step::Accepted;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.starting", Vec::new())),
                question: None,
                summary: None,
                ask_ai: None,
                accepted: true,
            };
        }
        if is_no(text) {
            self.step = Step::Version;
            self.clarify = 0;
            return Turn {
                ack: Some(("oneclient.ai_setup.ack.changing", Vec::new())),
                question: Some(Question {
                    key: "oneclient.ai_setup.q.version",
                    args: Vec::new(),
                }),
                summary: None,
                ask_ai: None,
                accepted: false,
            };
        }
        // Anything else at the summary is not a yes: ask once more, and keep the
        // summary on screen so nothing is lost.
        let _ = ctx;
        let mut turn = self.summary_turn(false);
        turn.ack = Some(("oneclient.ai_setup.ack.need_yes", Vec::new()));
        turn
    }

    fn summary_turn(&self, accepted: bool) -> Turn {
        let version = self
            .answers
            .version
            .clone()
            .unwrap_or_else(|| "26.4.1".to_owned());
        let kind = self.answers.kind.unwrap_or(Kind::Survival);
        let size = self.answers.size.unwrap_or(Size::Medium);
        let undo = self.undo_supported;
        let mut steps = vec![
            ("oneclient.ai_setup.plan.fabric", vec![version.clone()]),
            ("oneclient.ai_setup.plan.performance", Vec::new()),
            (
                "oneclient.ai_setup.plan.pack",
                vec![kind.key().to_owned(), size.approx().to_string()],
            ),
        ];
        if undo {
            steps.push(("oneclient.ai_setup.plan.undo", Vec::new()));
        }
        Turn {
            ack: None,
            question: None,
            summary: Some(Summary {
                version,
                kind: kind.key().to_owned(),
                size: size.key().to_owned(),
                steps,
                undo,
            }),
            ask_ai: None,
            accepted,
        }
    }
}

fn clean_version(raw: &str) -> String {
    let t = raw.trim().trim_start_matches(['v', 'V']).replace(' ', "");
    t
}

fn version_parts(v: &str) -> Vec<u32> {
    v.split(['.', '-', '+'])
        .take(3)
        .map(|p| p.parse::<u32>().unwrap_or(0))
        .collect()
}

fn nearest_versions(target: &str, versions: &[String], count: usize) -> Vec<String> {
    let want = version_parts(target);
    if want.is_empty() {
        return Vec::new();
    }
    let mut scored: Vec<(u32, &String)> = versions
        .iter()
        .map(|v| {
            let got = version_parts(v);
            let mut score = 0u32;
            for i in 0..want.len().max(got.len()) {
                let a = want.get(i).copied().unwrap_or(0);
                let b = got.get(i).copied().unwrap_or(0);
                score = score.saturating_add(
                    a.abs_diff(b) * [1_000_000, 1_000, 1].get(i).copied().unwrap_or(1),
                );
            }
            (score, v)
        })
        .collect();
    scored.sort_by_key(|(s, _)| *s);
    scored
        .into_iter()
        .take(count)
        .map(|(_, v)| v.clone())
        .collect()
}

fn parse_kind(text: &str) -> Option<Kind> {
    let t = text.to_lowercase();
    let t = t.trim();
    if t.contains("survival") {
        return Some(Kind::Survival);
    }
    if t == "rpg" || t.contains("rpg") || t.contains("role") {
        return Some(Kind::Rpg);
    }
    if t.contains("performance") || t.contains("fps") || t.contains("speed") || t == "perf" {
        return Some(Kind::PerformanceOnly);
    }
    if t.contains("specific")
        || t.contains("custom")
        || t.contains("these mods")
        || t.contains("my mods")
    {
        return Some(Kind::SpecificMods);
    }
    None
}

fn parse_size(text: &str) -> Option<Size> {
    let t = text.to_lowercase();
    let t = t.trim();
    if t.contains("light") || t.contains("few") || t.contains("small") {
        return Some(Size::Light);
    }
    if t.contains("medium") || t.contains("normal") || t.contains("solid") {
        return Some(Size::Medium);
    }
    if t.contains("many") || t.contains("lot") || t.contains("heavy") || t.contains("max") {
        return Some(Size::Many);
    }
    // A bare number is a count.
    if let Ok(n) = t.parse::<u32>() {
        return Some(match n {
            0..=14 => Size::Light,
            15..=34 => Size::Medium,
            _ => Size::Many,
        });
    }
    None
}

fn is_pick_for_me(text: &str) -> bool {
    let t = text.to_lowercase();
    let t = t.trim();
    t.contains("not sure")
        || t.contains("don't know")
        || t.contains("dont know")
        || t.contains("pick for me")
        || t.contains("you pick")
        || t.contains("you choose")
        || t == "newest"
        || t == "latest"
        || t.contains("up to you")
}

fn is_yes(text: &str) -> bool {
    let t = text.to_lowercase();
    let t = t.trim();
    matches!(
        t,
        "yes"
            | "y"
            | "yeah"
            | "yep"
            | "ok"
            | "okay"
            | "sure"
            | "go"
            | "start"
            | "do it"
            | "yes please"
    )
}

fn is_no(text: &str) -> bool {
    let t = text.to_lowercase();
    let t = t.trim();
    matches!(t, "no" | "n" | "nope" | "cancel" | "stop" | "not now")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn versions() -> Vec<String> {
        vec![
            "26.4.1".to_owned(),
            "26.3.2".to_owned(),
            "1.21.11".to_owned(),
            "1.21.1".to_owned(),
            "1.20.6".to_owned(),
            "1.19.4".to_owned(),
        ]
    }

    fn ctx<'a>(versions: &'a [String], undo: bool) -> Ctx<'a> {
        Ctx {
            versions,
            undo_supported: undo,
        }
    }

    #[test]
    fn opening_asks_exactly_one_question() {
        let s = AiSetup::new();
        let t = s.opening();
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.version"
        );
        assert!(t.summary.is_none());
        assert!(!t.accepted);
    }

    #[test]
    fn real_version_is_acknowledged_then_kind_asked() {
        let v = versions();
        let mut s = AiSetup::new();
        let t = s.submit("26.4.1", &ctx(&v, true));
        assert_eq!(s.answers.version.as_deref(), Some("26.4.1"));
        assert_eq!(t.ack.as_ref().unwrap().0, "oneclient.ai_setup.ack.version");
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.kind"
        );
    }

    #[test]
    fn version_with_v_prefix_still_matches() {
        let v = versions();
        let mut s = AiSetup::new();
        let t = s.submit("v1.21.11", &ctx(&v, true));
        assert_eq!(s.answers.version.as_deref(), Some("1.21.11"));
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.kind"
        );
    }

    #[test]
    fn missing_version_offers_the_nearest_real_ones() {
        let v = versions();
        let mut s = AiSetup::new();
        let t = s.submit("1.20.9", &ctx(&v, true));
        assert!(
            s.answers.version.is_none(),
            "must not accept a version that does not exist"
        );
        let q = t.question.unwrap();
        assert_eq!(q.key, "oneclient.ai_setup.q.version_which");
        assert_eq!(q.args, vec!["1.20.6".to_owned(), "1.21.11".to_owned()]);
    }

    #[test]
    fn not_sure_picks_the_newest() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("not sure, you pick", &ctx(&v, true));
        assert_eq!(s.answers.version.as_deref(), Some("26.4.1"));
    }

    #[test]
    fn kind_rpg_then_size_question() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, true));
        let t = s.submit("RPG", &ctx(&v, true));
        assert_eq!(s.answers.kind, Some(Kind::Rpg));
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.size"
        );
    }

    #[test]
    fn unknown_kind_gets_one_clarifying_question_not_a_menu() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, true));
        let t = s.submit("banana", &ctx(&v, true));
        assert_eq!(
            t.ack.as_ref().unwrap().0,
            "oneclient.ai_setup.ack.kind_unclear"
        );
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.kind"
        );
        assert!(t.ask_ai.is_none());
    }

    #[test]
    fn second_unknown_kind_keeps_words_asks_ai_and_moves_on() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, true));
        s.submit("banana", &ctx(&v, true));
        let t = s.submit("a quiet horror pack", &ctx(&v, true));
        assert_eq!(t.ask_ai.as_deref(), Some("a quiet horror pack"));
        assert_eq!(
            t.question.as_ref().unwrap().key,
            "oneclient.ai_setup.q.size"
        );
        assert_eq!(s.answers.kind_free.as_deref(), Some("a quiet horror pack"));
    }

    #[test]
    fn summary_only_promises_undo_when_undo_exists() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, false));
        s.submit("rpg", &ctx(&v, false));
        let t = s.submit("medium", &ctx(&v, false));
        let sum = t.summary.unwrap();
        assert!(!sum.undo);
        assert!(sum
            .steps
            .iter()
            .all(|(k, _)| *k != "oneclient.ai_setup.plan.undo"));
        assert_eq!(sum.steps.len(), 3);

        let mut s2 = AiSetup::new();
        s2.submit("26.4.1", &ctx(&v, true));
        s2.submit("rpg", &ctx(&v, true));
        let t2 = s2.submit("medium", &ctx(&v, true));
        let sum2 = t2.summary.unwrap();
        assert!(sum2.undo);
        assert_eq!(sum2.steps.len(), 4);
        assert_eq!(sum2.steps[3].0, "oneclient.ai_setup.plan.undo");
    }

    #[test]
    fn nothing_is_accepted_until_yes() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, true));
        s.submit("rpg", &ctx(&v, true));
        let t = s.submit("medium", &ctx(&v, true));
        assert!(!t.accepted);
        let t = s.submit("hmm", &ctx(&v, true));
        assert!(!t.accepted);
        let t = s.submit("yes", &ctx(&v, true));
        assert!(t.accepted);
        assert_eq!(s.step, Step::Accepted);
    }

    #[test]
    fn bare_number_as_size_is_understood() {
        let v = versions();
        let mut s = AiSetup::new();
        s.submit("26.4.1", &ctx(&v, true));
        s.submit("survival", &ctx(&v, true));
        let t = s.submit("40", &ctx(&v, true));
        assert_eq!(s.answers.size, Some(Size::Many));
        assert!(t.summary.is_some());
    }

    #[test]
    fn flow_always_reaches_a_summary() {
        let v = versions();
        let mut s = AiSetup::new();
        let mut saw_summary = false;
        for _ in 0..8 {
            let t = s.submit("blah", &ctx(&v, true));
            if t.summary.is_some() {
                saw_summary = true;
                break;
            }
        }
        assert!(saw_summary, "the assistant must never stall mid-question");
    }
}
