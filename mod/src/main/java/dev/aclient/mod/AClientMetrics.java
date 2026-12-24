package dev.aclient.mod;

/**
 * The in-game card's measurements, taken off his 37740 in pixels and kept in one place
 * so every in-game screen is built to the same numbers instead of measuring the
 * reference again.
 *
 * His card sits at x 199-472, y 168-617 in the 1344-wide reference: 273 x 449 px,
 * a width-to-height of 0.608. At the 1.91 screen pixels his card gets per unit that is
 * a 143 x 236 unit card. A row is inset 19 px from each side edge, which is 10 units;
 * rows are 39 px tall (20 units), the gap between them is 7 px (4 units).
 *
 * The type is set once for the card from his ratios: his subtitle cap is 2.6% of the
 * card width and his wordmark cap is 3.7%, which is the ui font at size 6 and the
 * ui_big font at size 8. Nothing in a screen scales a label on its own - if a label
 * does not fit at that size, the label is too long or the row is too narrow.
 */
public final class AClientMetrics {
    /** Card width in the units the in-game screens lay out in. */
    public static final int CARD_W = 143;
    /** Card height, at his 0.608 width-to-height. */
    public static final int CARD_H = 236;
    /** His width-to-height, for anything that has to hold the same shape. */
    public static final float CARD_RATIO = 0.608f;
    /** Inset from the card's side edge to a row. */
    public static final int INSET = 10;
    /** A row's height. */
    public static final int ROW_H = 20;
    /** The gap between rows. */
    public static final int GAP = 4;
    /** A row's corner radius: his 39 px rows have a 7 px corner, which is 4 units. */
    public static final int ROW_RADIUS = 4;
    /** The card's corner radius. Not readable off his image past the border glow; kept. */
    public static final int RADIUS = 10;
    /** The mark: his cube is 54 px wide, 19 px in from the left edge. */
    public static final int MARK = 28;
    /** The card takes this share of the screen's height, as his does (449 of 756). */
    public static final float HEIGHT_SHARE = 0.60f;
    /**
     * The optimizer panel's share of the game window's width. His step-2 panel runs
     * x 785-1230 of the 672 px wide screenshot it is drawn in, which is 445 px, 66%.
     */
    public static final float PANEL_SHARE = 0.66f;

    private AClientMetrics() {
    }
}
