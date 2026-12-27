use freya::prelude::*;
use freya::query::MutationStateData;
use oneclient_auth::MinecraftAccount;

use crate::components::{Button, Icon, IconType, TextInput, use_microsoft_login};
use crate::hooks::{
    AddOfflineAccountKeys, try_default_account, use_add_offline_account, use_current_account,
};
use crate::i18n::t;
use crate::routes::Route;
use crate::theme::{colors, rounded, text_size};
use crate::view::onboarding::{
    onboarding_illustration, onboarding_nav, onboarding_page, step_heading,
};

#[derive(PartialEq)]
pub struct OnboardingAccount;

impl Component for OnboardingAccount {
    fn render(&self) -> impl IntoElement {
        let account_query = use_current_account();
        let msa = use_microsoft_login();
        let add_offline = use_add_offline_account();

        let account = try_default_account(&account_query);
        let has_account = account.is_some();

        let mut offline_name = use_state(String::new);
        let offline_error = match &*add_offline.read().state() {
            MutationStateData::Settled { res: Err(err), .. } => Some(err.to_string()),
            MutationStateData::Loading {
                res: Some(Err(err)),
            } => Some(err.to_string()),
            _ => None,
        };

        let content = rect()
            .vertical()
            .width(Size::fill())
            .spacing(24.)
            .child(step_heading(
                t("oneclient.onboarding.account.title"),
                t("oneclient.onboarding.account.subtitle"),
            ))
            .child(match &account {
                Some(account) => account_preview(account).into_element(),
                None => {
                    let start = msa.clone();
                    let add = add_offline;
                    let mut name = offline_name;
                    sign_in_card(
                        msa.pending,
                        msa.error.clone(),
                        offline_name,
                        offline_error,
                        move |_| start.start(),
                        move |_| {
                            let chosen = name.peek().trim().to_string();
                            if chosen.is_empty() {
                                return;
                            }
                            add.mutate(AddOfflineAccountKeys { username: chosen });
                        },
                    )
                    .into_element()
                }
            })
            .into_element();

        let page = onboarding_page(
            onboarding_illustration(IconType::IconLogo),
            content,
            onboarding_nav(
                Some(Route::OnboardingMigration {}),
                Route::OnboardingSummary {},
                has_account,
            ),
        );

        rect()
            .width(Size::fill())
            .height(Size::fill())
            .child(page)
            .maybe_child(msa.popup())
    }
}

fn account_preview(account: &MinecraftAccount) -> impl IntoElement {
    // The card says what the account is in words a player reads. An offline account has no
    // skin to show, so its first letter stands in for a picture; the identifier behind it is
    // for the settings screen and the log, not for here.
    let initial = account
        .username
        .chars()
        .next()
        .map(|c| c.to_uppercase().to_string())
        .unwrap_or_default();
    let kind = if account.is_microsoft() {
        t("oneclient.onboarding.account.microsoft")
    } else {
        t("oneclient.onboarding.account.offline")
    };

    rect()
        .horizontal()
        .width(Size::fill())
        .spacing(24.)
        .child(
            rect()
                .horizontal()
                .spacing(12.)
                .cross_align(Alignment::Center)
                .child(
                    rect()
                        .width(Size::px(48.))
                        .height(Size::px(48.))
                        .center()
                        .corner_radius(rounded(24.))
                        .background(colors::page_elevated())
                        .child(
                            label()
                                .text(initial)
                                .font_size(text_size(20.))
                                .font_weight(FontWeight::SEMI_BOLD)
                                .color(colors::fg_primary()),
                        ),
                )
                .child(
                    rect()
                        .vertical()
                        .spacing(4.)
                        .child(
                            label()
                                .text(account.username.clone())
                                .font_size(text_size(16.))
                                .font_weight(FontWeight::SEMI_BOLD)
                                .color(colors::fg_primary()),
                        )
                        .child(
                            label()
                                .text(kind)
                                .font_size(text_size(12.))
                                .color(colors::fg_secondary()),
                        ),
                ),
        )
        .into_element()
}

fn sign_in_card(
    pending: bool,
    error: Option<String>,
    offline_name: State<String>,
    offline_error: Option<String>,
    on_add: impl FnMut(Event<PressEventData>) + 'static,
    on_offline: impl FnMut(Event<PressEventData>) + 'static,
) -> impl IntoElement {
    rect()
        .vertical()
        .spacing(12.)
        .cross_align(Alignment::Start)
        .child(
            Button::new()
                .primary()
                .large()
                .enabled(!pending)
                .on_press(on_add)
                .text(if pending {
                    t("oneclient.onboarding.account.signing_in")
                } else {
                    t("oneclient.onboarding.account.add")
                }),
        )
        .maybe_child(error.map(|message| {
            rect()
                .horizontal()
                .cross_align(Alignment::Center)
                .spacing(6.)
                .child(
                    Icon::new(IconType::AlertTriangle)
                        .size(13.)
                        .color(colors::danger()),
                )
                .child(
                    label()
                        .text(message)
                        .font_size(text_size(12.))
                        .color(colors::danger()),
                )
                .into_element()
        }))
        .child(
            label()
                .text(t("oneclient.onboarding.account.offline_label"))
                .font_size(text_size(13.))
                .color(colors::fg_secondary()),
        )
        .child(
            rect()
                .horizontal()
                .spacing(8.)
                .cross_align(Alignment::Center)
                .child(
                    rect()
                        .width(Size::px(200.))
                        .child(TextInput::new(offline_name).placeholder(t(
                            "oneclient.onboarding.account.offline_placeholder",
                        ))),
                )
                .child(
                    Button::new()
                        .secondary()
                        .on_press(on_offline)
                        .text(t("oneclient.onboarding.account.offline_confirm")),
                ),
        )
        .maybe_child(offline_error.map(|message| {
            label()
                .text(message)
                .font_size(text_size(12.))
                .color(colors::danger())
        }))
        .into_element()
}
