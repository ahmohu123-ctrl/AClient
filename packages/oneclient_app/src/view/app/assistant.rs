//! The assistant panel: the setup dialogue from `ai_setup`, drawn.
//!
//! The conversation itself lives in `ai_setup`; this file only shows the turns it
//! hands back and sends the player's answers to it. One question is on screen at a
//! time, the plan appears before anything is created, and nothing is created until
//! the player says yes to that plan.

use freya::prelude::*;
use freya::router::RouterContext;
use oneclient_common::domain::GameLoader;
use oneclient_core::GameVersionKind;
use oneclient_core::clusters::ClusterKind;

use crate::Route;
use crate::ai_setup::{AiSetup, Answers, Ctx, Kind, Summary};
use crate::components::{Button, ScrollArea, TextInput};
use crate::hooks::{ClusterAction, game_versions, use_cluster_mutation, use_game_versions};
use crate::i18n::{t, tf};
use crate::theme::{colors, rounded, text_size};

/// One line of the transcript: something the assistant said, something the player
/// said, or the plan.
#[derive(Clone, PartialEq)]
enum Line {
    Said {
        key: &'static str,
        args: Vec<String>,
    },
    Player(String),
    Plan(Summary),
}

const COMPOSER_HEIGHT: f32 = 84.;

#[derive(PartialEq)]
pub struct Assistant;

impl Component for Assistant {
    fn render(&self) -> impl IntoElement {
        let mut setup = use_state(|| AiSetup::new());
        let mut lines = use_state(Vec::<Line>::new);
        let mut draft = use_state(String::new);
        let versions_query = use_game_versions();
        let mutation = use_cluster_mutation();

        // The real Mojang list, releases only: the assistant must never offer a
        // version the launcher cannot install.
        let versions: Vec<String> = game_versions(&versions_query)
            .map(|list| {
                list.iter()
                    .filter(|version| version.kind == GameVersionKind::Release)
                    .map(|version| version.id.clone())
                    .collect()
            })
            .unwrap_or_default();

        // One answer path for typing, pressing Send, and the plan's two buttons:
        // they all run the same code, so the plan cannot be answered two ways.
        let mutation_seed = mutation.clone();
        let versions_seed = versions.clone();
        let answer = move || {
            let (mut setup, mut lines, mut draft) = (setup, lines, draft);
            let versions = versions_seed.clone();
            let mutation = mutation_seed.clone();
            move |text: String| {
                if let Some(action) = submit(text, setup, lines, draft, &versions) {
                    mutation.mutate(action);
                    let _ = RouterContext::get().push(Route::Clusters {});
                }
            }
        };

        let on_enter = EventHandler::new(answer());
        let on_click = EventHandler::new(answer());
        let on_answer = EventHandler::new(answer());

        let mut transcript = rect().vertical().width(Size::fill()).spacing(12.);
        transcript = transcript.child(said(&opening_line(&versions)));
        for line in lines.read().iter() {
            transcript = transcript.child(match line {
                Line::Said { key, args } => said(&said_text(*key, args)),
                Line::Player(text) => spoken(text),
                Line::Plan(summary) => plan_card(summary.clone(), on_answer.clone()),
            });
        }

        rect()
            .vertical()
            .width(Size::fill())
            .height(Size::fill())
            .overflow(Overflow::Clip)
            .child(
                ScrollArea::new()
                    .width(Size::fill())
                    .height(Size::fill())
                    .child(
                        rect()
                            .vertical()
                            .width(Size::fill())
                            // room for the pinned row, so the last line of the
                            // transcript can be scrolled clear of it
                            .padding(Gaps::new(0., 40., COMPOSER_HEIGHT + 16., 40.))
                            .spacing(24.)
                            .child(header())
                            .child(transcript),
                    ),
            )
            // pinned to the window rather than sitting after the transcript: the page
            // reads as one screen at any height, and the row stays where a player's
            // hand expects it while the transcript scrolls behind it
            .child(
                rect()
                    // the row is held to the window by its two edges, not by a width:
                    // a 100% width plus the row's padding measured wider than the window
                    // and put the Send button outside it
                    .height(Size::px(COMPOSER_HEIGHT))
                    .position(Position::new_global().bottom(0.).left(0.).right(0.))
                    .layer(Layer::OverlayLevel(3))
                    .background(colors::page())
                    // the page's horizontal padding belongs to this pinned row, not to
                    // the composer inside it: the row's own padding is measured against
                    // the window, the composer's was measured against the row and pushed
                    // the Send button past the right edge of the window
                    .padding(Gaps::new(0., 40., 0., 40.))
                    .child(composer(on_enter, on_click, draft)),
            )
    }
}

fn header() -> Element {
    rect()
        .vertical()
        .spacing(2.)
        .child(
            label()
                .text(t("oneclient.ai_setup.title"))
                .font_size(text_size(32.))
                .font_weight(FontWeight::BOLD)
                .color(colors::fg_primary()),
        )
        .child(
            label()
                .text(t("oneclient.ai_setup.summary.nothing_downloads"))
                .font_size(text_size(13.))
                .color(colors::fg_secondary()),
        )
        .into_element()
}

fn said_text(key: &'static str, args: &[String]) -> String {
    if args.is_empty() {
        return t(key).to_string();
    }
    let refs: Vec<&dyn std::fmt::Display> = args
        .iter()
        .map(|arg| arg as &dyn std::fmt::Display)
        .collect();
    tf(key, &refs)
}

/// The first question. It names the newest real version, so it is built at render
/// time rather than stored, and it stays right while the version list is loading.
fn opening_line(versions: &[String]) -> String {
    match versions.first() {
        Some(newest) => tf("oneclient.ai_setup.q.version", &[newest]),
        None => t("oneclient.ai_setup.q.version_offline").to_string(),
    }
}

fn said(text: &str) -> Element {
    rect()
        .vertical()
        .width(Size::fill())
        .child(
            label()
                .text(text.to_string())
                .font_size(text_size(15.))
                .color(colors::fg_primary()),
        )
        .into_element()
}

fn spoken(text: &str) -> Element {
    rect()
        .horizontal()
        .width(Size::fill())
        .main_align(Alignment::End)
        .child(
            rect()
                .padding(Gaps::new(8., 12., 8., 12.))
                .corner_radius(rounded(10.))
                .background(colors::component_bg())
                .child(
                    label()
                        .text(text.to_string())
                        .font_size(text_size(14.))
                        .color(colors::fg_primary()),
                ),
        )
        .into_element()
}

fn plan_card(summary: Summary, on_answer: EventHandler<String>) -> Element {
    let mut card = rect()
        .vertical()
        .width(Size::fill())
        .padding(Gaps::new(16., 18., 16., 18.))
        .corner_radius(rounded(12.))
        .background(colors::component_bg())
        .spacing(10.)
        .child(
            label()
                .text(t("oneclient.ai_setup.summary.title"))
                .font_size(text_size(16.))
                .font_weight(FontWeight::BOLD)
                .color(colors::fg_primary()),
        );

    card = card.child(strip_row(
        t("oneclient.ai_setup.strip.version"),
        &summary.version,
    ));
    card = card.child(strip_row(t("oneclient.ai_setup.strip.kind"), &summary.kind));
    card = card.child(strip_row(t("oneclient.ai_setup.strip.mods"), &summary.size));

    for (key, args) in &summary.steps {
        card = card.child(
            label()
                .text(format!("- {}", said_text(*key, args)))
                .font_size(text_size(14.))
                .color(colors::fg_primary()),
        );
    }

    let yes = on_answer.clone();
    let no = on_answer;

    card.child(
        label()
            .text(t("oneclient.ai_setup.summary.worlds"))
            .font_size(text_size(12.))
            .color(colors::fg_secondary()),
    )
    .child(
        label()
            .text(t("oneclient.ai_setup.summary.shall_i_start"))
            .font_size(text_size(14.))
            .color(colors::fg_secondary()),
    )
    .child(
        rect()
            .horizontal()
            .spacing(8.)
            .child(
                Button::new()
                    .text(t("oneclient.common.yes"))
                    .on_press(EventHandler::new(move |_: Event<PressEventData>| {
                        yes.call("yes".to_string());
                    })),
            )
            .child(
                Button::new()
                    .secondary()
                    .text(t("oneclient.common.no"))
                    .on_press(EventHandler::new(move |_: Event<PressEventData>| {
                        no.call("no".to_string());
                    })),
            ),
    )
    .into_element()
}

fn strip_row(label_key: &str, value: &str) -> Element {
    rect()
        .horizontal()
        .width(Size::fill())
        .spacing(8.)
        .child(
            rect().width(Size::px(70.)).child(
                label()
                    .text(label_key.to_string())
                    .font_size(text_size(12.))
                    .color(colors::fg_secondary()),
            ),
        )
        .child(
            label()
                .text(value.to_string())
                .font_size(text_size(13.))
                .color(colors::fg_primary()),
        )
        .into_element()
}

fn composer(
    on_enter: EventHandler<String>,
    on_click: EventHandler<String>,
    draft: State<String>,
) -> Element {
    // The row carries its own height: without it the scroll area above it took the
    // whole window and the field and its button were pushed out of sight.
    rect()
        .horizontal()
        .width(Size::fill())
        .height(Size::px(COMPOSER_HEIGHT))
        .cross_align(Alignment::Center)
        .spacing(8.)
        // the button is out of the row's flow and pinned to the row's right edge, and
        // the field is told to leave that much room: a flex child next to a fixed one
        // measured itself against the whole row and pushed the button out of the window
        .padding(Gaps::new(12., 104., 16., 0.))
        .child(
            rect()
                .width(Size::fill())
                .min_width(Size::px(0.))
                .height(Size::px(40.))
                .child(
                TextInput::new(draft)
                    .placeholder(t("oneclient.ai_setup.input.placeholder"))
                    .width(Size::fill())
                    .height(Size::px(40.))
                    .auto_focus(true)
                    .on_submit(EventHandler::new(move |text: String| {
                        if !text.trim().is_empty() {
                            on_enter.call(text);
                        }
                    })),
            ),
        )
        .child(
            // The row is tight, so the button gets its own width: without it the
            // label wrapped to one letter per line and the button was a sliver.
            Button::new()
                .text(t("oneclient.ai_setup.send"))
                .width(Size::px(96.))
                .height(Size::px(40.))
                .position(Position::new_absolute().right(0.).top(12.))
                .on_press(EventHandler::new(move |_: Event<PressEventData>| {
                    let text = draft.read().clone();
                    if !text.trim().is_empty() {
                        on_click.call(text);
                    }
                })),
        )
        .into_element()
}

/// Feed one answer to the conversation. Returns the instance to create when the
/// player has said yes to the plan, so the caller does the creating and the moving.
fn submit(
    text: String,
    mut setup: State<AiSetup>,
    mut lines: State<Vec<Line>>,
    mut draft: State<String>,
    versions: &[String],
) -> Option<ClusterAction> {
    let trimmed = text.trim().to_string();
    if trimmed.is_empty() {
        return None;
    }
    draft.set(String::new());
    lines.write().push(Line::Player(trimmed.clone()));

    let turn = {
        let ctx = Ctx {
            versions,
            // The panel has no undo of its own yet, so the plan must not promise one.
            undo_supported: false,
        };
        setup.write().submit(&trimmed, &ctx)
    };

    if let Some((key, args)) = turn.ack.clone() {
        lines.write().push(Line::Said { key, args });
    }
    if let Some(question) = turn.question.clone() {
        lines.write().push(Line::Said {
            key: question.key,
            args: question.args,
        });
    }
    if let Some(summary) = turn.summary.clone() {
        lines.write().push(Line::Plan(summary));
    }
    if turn.accepted {
        let answers = setup.read().answers.clone();
        return create_action(&answers);
    }
    None
}

fn create_action(answers: &Answers) -> Option<ClusterAction> {
    let version = answers.version.clone()?;
    Some(ClusterAction::CreateInstance {
        kind: ClusterKind::AClinte,
        name: instance_name(answers, &version),
        mc_version: version,
        mc_loader: GameLoader::Fabric,
        mc_loader_version: None,
        description: None,
        tags: Vec::new(),
        cover_source: None,
        // No list: the install path takes the performance set it is allowed to
        // install, which is the curated list, and nothing else.
        bundles: None,
        require_bundles: false,
        // Its own folder, so the whole instance can be removed in one go and it
        // never shares files with an instance the player already has.
        dedicated: true,
        shared_group: None,
    })
}

fn instance_name(answers: &Answers, version: &str) -> String {
    match answers.kind {
        Some(Kind::Survival) => format!("Survival {version}"),
        Some(Kind::Rpg) => format!("RPG {version}"),
        Some(Kind::PerformanceOnly) => format!("Performance {version}"),
        Some(Kind::SpecificMods) => format!("Mods {version}"),
        None => match answers.kind_free.as_deref() {
            Some(words) => {
                let short: String = words.chars().take(40).collect();
                format!("{} {version}", short.trim())
            }
            None => format!("AClinte {version}"),
        },
    }
}
