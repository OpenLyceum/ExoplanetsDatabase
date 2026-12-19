/**
 * PlotGalleryScreenSummaryContent.ts
 *
 * Screen-reader summary for the Plot Gallery. The current details name the plot shown; its
 * caption is read with the plot.
 */

import { DerivedProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { StringManager } from "../../i18n/StringManager.js";
import { GalleryPreset } from "../model/GalleryPreset.js";
import type { PlotGalleryModel } from "../model/PlotGalleryModel.js";

export class PlotGalleryScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: PlotGalleryModel) {
    const strings = StringManager.getInstance();
    const a11y = strings.getPlotGalleryA11yStrings();
    const presets = strings.getPlotGalleryStrings().presets;
    const titles = GalleryPreset.enumeration.values.map((preset) => presets[preset.key].titleStringProperty);
    const currentDetails = DerivedProperty.deriveAny(
      [model.presetProperty, a11y.currentDetailsPatternStringProperty, ...titles],
      () => {
        const preset = model.presetProperty.value;
        const title = presets[preset.key].titleStringProperty.value;
        return StringUtils.fillIn(a11y.currentDetailsPatternStringProperty.value, { plot: title });
      },
    );
    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetails,
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
