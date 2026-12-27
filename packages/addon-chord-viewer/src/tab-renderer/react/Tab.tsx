// Ported from @achorde/tab-renderer@0.8.5 (MIT). See PROVENANCE.md.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from "react";
import { parseTab } from "../../../../tab-renderer/core/parseTab";
import { prepareSongFromParsedTab } from "../../../../tab-renderer/core/prepareSongFromParsedTab";
import { transposeParsedTab } from "../../../../tab-renderer/core/transposeParsedTab";
import { DEFAULT_TAB_STYLE, type PreparedSong, type TabStyleConfig } from "../../../../tab-renderer/core/preparedTypes";
import { TabRoot } from "./TabRoot";
import { TabSection } from "./TabSection";
import type { TabProps } from "./types";
import { buildTabNodes } from "./styled/buildTabNodes";
import { TabStyledContainer } from "./styled/TabStyledContainer";
import { TabStyledSection } from "./styled/TabStyledSection";

function mergeStyle(partial?: Partial<TabStyleConfig>): TabStyleConfig {
  return { ...DEFAULT_TAB_STYLE, ...partial };
}

function TabComponent({ body, className, style: stylePartial }: TabProps) {
  const style = mergeStyle(stylePartial);

  const prepared = useMemo(() => {
    const parsed = parseTab(body, { hideTablature: style.hideTablature });
    const transposed =
      style.transposeNumber === 0
        ? parsed
        : transposeParsedTab(parsed, style.transposeNumber);
    return prepareSongFromParsedTab(transposed, {
      viewMode: style.viewMode,
    });
  }, [body, style]);

  return <PreparedTab song={prepared} className={className} style={style} />;
}

export function PreparedTab({ song, className, style }: { song: PreparedSong; className?: string; style: TabStyleConfig }) {
  const sectionNodes = useMemo(() => buildTabNodes(song.sections, style), [song, style]);

  return (
    <TabStyledContainer className={className} style={style}>
      {sectionNodes.map((section, index) => (
        <TabStyledSection
          key={index}
          title={section.title}
          nodes={section.nodes}
          index={index}
          fontSize={style.fontSize}
          lineHeight={style.lineHeight}
          sectionGap={style.sectionGap}
          sectionTitleColor={style.sectionTitleColor}
          sectionTitleFontSize={style.sectionTitleFontSize}
        />
      ))}
    </TabStyledContainer>
  );
}

export function OriginalLyricsTab({ text, className, style }: { text: string; className?: string; style: TabStyleConfig }) {
  return (
    <TabStyledContainer className={className} style={style} plainText>
      {text}
    </TabStyledContainer>
  );
}

export const Tab = Object.assign(TabComponent, {
  Root: TabRoot,
  Section: TabSection,
});
