import { IsString, IsOptional, IsArray } from 'class-validator';
import { AnalyzeBlogDto } from './dto/analyze-blog.dto';

interface ScoreResult {
  score: number;
  maxScore: number;
  passed: boolean;
  recommendations: string[];
  details?: any;
}

interface AnalysisResult {
  overall: number;
  seo: ScoreResult;
  aeo: ScoreResult;
  geo: ScoreResult;
  gsc: ScoreResult;
  recommendations: string[];
}

function addUnique(arr: string[], item: string): void {
  if (!arr.includes(item)) arr.push(item);
}

export class SeoScoringService {
  analyze(rawDto: AnalyzeBlogDto): AnalysisResult {
    const dto = this.normalize(rawDto);
    const blocks = dto.blocks || [];
    const seo = this.scoreSeo(blocks, dto);
    const aeo = this.scoreAeo(blocks, dto);
    const geo = this.scoreGeo(blocks, dto);
    const gsc = this.scoreGsc(blocks, dto);

    const overall = Math.round(
      seo.score * 0.4 + aeo.score * 0.25 + geo.score * 0.2 + gsc.score * 0.15,
    );

    const recommendations = [
      ...seo.recommendations,
      ...aeo.recommendations,
      ...geo.recommendations,
      ...gsc.recommendations,
    ];

    return { overall, seo, aeo, geo, gsc, recommendations };
  }

  /**
   * Normalize input so scoring is accurate whether the caller sends top-level
   * SEO fields or a nested `seoMeta` object (the admin sends `seoMeta`).
   * This was the cause of "random" scores — meta fields were always undefined.
   */
  private normalize(dto: AnalyzeBlogDto): AnalyzeBlogDto {
    const seo: any = (dto as any).seoMeta || {};
    const pick = (...vals: any[]) =>
      vals.find((v) => v !== undefined && v !== null && v !== '') || '';
    return {
      ...dto,
      blocks: dto.blocks || [],
      title: pick((dto as any).title, seo.metaTitle),
      summary: pick((dto as any).summary),
      metaTitle: pick(dto.metaTitle, seo.metaTitle, (dto as any).title),
      metaDescription: pick(dto.metaDescription, seo.metaDescription),
      ogTitle: pick(dto.ogTitle, seo.ogTitle),
      ogDescription: pick(dto.ogDescription, seo.ogDescription),
      ogImage: pick(dto.ogImage, seo.ogImage),
      canonicalUrl: pick(dto.canonicalUrl, seo.canonicalUrl),
      customJsonLd: pick(dto.customJsonLd, seo.customJsonLd),
      author: pick(dto.author),
      noIndex: (dto as any).noIndex === true || seo.noIndex === true,
    } as AnalyzeBlogDto;
  }

  private scoreSeo(blocks: any[], dto: AnalyzeBlogDto): ScoreResult {
    const recs: string[] = [];
    let score = 100;

    const metaTitle = dto.metaTitle || '';
    if (!metaTitle) {
      score -= 15;
      addUnique(recs, 'Add a meta title (30-60 characters)');
    } else if (metaTitle.length < 30 || metaTitle.length > 60) {
      score -= 8;
      addUnique(recs, `Meta title is ${metaTitle.length} chars; aim for 30-60`);
    }

    const metaDesc = dto.metaDescription || '';
    if (!metaDesc) {
      score -= 15;
      addUnique(recs, 'Add a meta description (120-160 characters)');
    } else if (metaDesc.length < 120 || metaDesc.length > 160) {
      score -= 8;
      addUnique(
        recs,
        `Meta description is ${metaDesc.length} chars; aim for 120-160`,
      );
    }

    const h1Count = blocks.filter(
      (b: any) => b.type === 'heading' && b.content?.level === 1,
    ).length;
    if (h1Count === 0) {
      score -= 15;
      addUnique(recs, 'Add exactly one H1 heading');
    } else if (h1Count > 1) {
      score -= 10;
      addUnique(recs, `Found ${h1Count} H1 headings; use exactly one`);
    }

    const headingLevels = blocks
      .filter((b: any) => b.type === 'heading' && b.content?.level)
      .map((b: any) => b.content.level);
    const hierarchyIssues = this.checkHeadingHierarchy(headingLevels);
    if (hierarchyIssues.length > 0) {
      score -= 10;
      addUnique(recs, `Fix heading hierarchy: ${hierarchyIssues.join(', ')}`);
    }

    const keyword = this.extractPrimaryKeyword(
      metaTitle || blocks[0]?.content?.text || '',
    );
    const firstParagraph =
      blocks.find((b: any) => b.type === 'paragraph')?.content?.text || '';
    if (
      keyword &&
      !this.containsCI(metaTitle, keyword) &&
      !this.containsCI(firstParagraph, keyword)
    ) {
      score -= 5;
      addUnique(
        recs,
        `Include primary keyword "${keyword}" in title or first paragraph`,
      );
    }

    const images = blocks.filter((b: any) => b.type === 'image');
    const imagesWithoutAlt = images.filter((b: any) => !b.content?.altText);
    if (images.length > 0) {
      const altCoverage =
        ((images.length - imagesWithoutAlt.length) / images.length) * 100;
      if (altCoverage < 80) {
        score -= 10;
        addUnique(
          recs,
          `Add alt text to ${imagesWithoutAlt.length} image(s) missing it (${Math.round(altCoverage)}% coverage)`,
        );
      }
    }

    const hasBacklinks = blocks.some(
      (b: any) =>
        b.type === 'backlink' ||
        /href=/.test(b.content?.html || b.content?.text || ''),
    );
    if (!hasBacklinks && blocks.length > 0) {
      score -= 5;
      addUnique(recs, 'Add internal backlinks to related content');
    }

    if (!dto.canonicalUrl) {
      score -= 5;
      addUnique(recs, 'Set a canonical URL');
    }

    const seoText = this.extractTextFromBlocks(blocks);
    const wordCount = seoText
      .split(/\s+/)
      .filter((w: string) => w.length > 0).length;
    if (blocks.length > 0 && wordCount < 300) {
      score -= 8;
      addUnique(
        recs,
        `Content is ${wordCount} words; aim for 300+ for better ranking`,
      );
    }

    return {
      score: Math.max(0, Math.round(score)),
      maxScore: 100,
      passed: score >= 80,
      recommendations: recs,
      details: {
        h1Count,
        headingLevels,
        imagesWithoutAlt: imagesWithoutAlt.length,
        totalImages: images.length,
        wordCount,
      },
    };
  }

  private scoreAeo(blocks: any[], dto: AnalyzeBlogDto): ScoreResult {
    const recs: string[] = [];
    let score = 100;

    const faqBlocks = blocks.filter((b: any) => b.type === 'faq');
    if (faqBlocks.length === 0) {
      score -= 25;
      addUnique(recs, 'Add FAQ blocks for AEO / featured snippet eligibility');
    }

    const firstParagraph =
      blocks.find((b: any) => b.type === 'paragraph')?.content?.text || '';
    const firstParagraphWords = firstParagraph
      .split(/\s+/)
      .filter((w: string) => w.length > 0).length;
    if (firstParagraphWords > 0 && firstParagraphWords > 50) {
      score -= 15;
      addUnique(
        recs,
        'First paragraph is too long for AEO (under 50 words recommended for direct answers)',
      );
    } else if (firstParagraphWords === 0) {
      score -= 20;
      addUnique(recs, 'Add a direct-answer summary paragraph at the top');
    }

    const howToBlocks = blocks.filter(
      (b: any) => b.type === 'embed' || b.content?.schemaType === 'HowTo',
    );
    if (
      howToBlocks.length === 0 &&
      this.isInstructionalTitle(metaTitleOr(dto))
    ) {
      score -= 10;
      addUnique(
        recs,
        'Consider adding HowTo structured data for instructional content',
      );
    }

    const questionHeadings = blocks.filter(
      (b: any) =>
        b.type === 'heading' &&
        /^(what|how|why|when|where|who|can|does|is|are)\b/i.test(
          b.content?.text || '',
        ),
    ).length;
    if (questionHeadings === 0 && blocks.length > 3) {
      score -= 10;
      addUnique(
        recs,
        'Add question-based headings (What is..., How to...) for featured snippets',
      );
    }

    return {
      score: Math.max(0, Math.round(score)),
      maxScore: 100,
      passed: score >= 80,
      recommendations: recs,
      details: {
        faqBlocks: faqBlocks.length,
        firstParagraphWords,
        questionHeadings,
      },
    };
  }

  private scoreGeo(blocks: any[], dto: AnalyzeBlogDto): ScoreResult {
    const recs: string[] = [];
    let score = 100;

    if (!dto.author || dto.author === 'Beautcia') {
      score -= 15;
      addUnique(
        recs,
        'Set a specific author name (not default "Beautcia") for GEO attribution',
      );
    }

    if (!dto.ogImage && !dto.metaTitle) {
      score -= 10;
      addUnique(recs, 'Add publisher organization data (ogImage, org name)');
    }

    const title = metaTitleOr(dto);
    const slug = this.generateSlug(title);
    if (
      slug.length < 3 ||
      slug.includes('__') ||
      slug.startsWith('-') ||
      slug.endsWith('-')
    ) {
      score -= 10;
      addUnique(
        recs,
        'Use a clean, readable URL slug without random characters',
      );
    }

    const textContent = this.extractTextFromBlocks(blocks);
    const entityMentions = this.countEntityMentions(textContent);
    if (entityMentions < 2) {
      score -= 10;
      addUnique(
        recs,
        'Include more entity mentions (people, organizations, places) for LLM understanding',
      );
    }

    const hasStats =
      /\d+%|\d+(?:\.\d+)?\s*(million|billion|thousand|percent|\$|₦|£|€)/.test(
        textContent,
      );
    if (!hasStats && blocks.length > 5) {
      score -= 5;
      addUnique(
        recs,
        'Add statistics, percentages, or structured data points for GEO credibility',
      );
    }

    return {
      score: Math.max(0, Math.round(score)),
      maxScore: 100,
      passed: score >= 80,
      recommendations: recs,
      details: { entityMentions, hasStats },
    };
  }

  private scoreGsc(blocks: any[], dto: AnalyzeBlogDto): ScoreResult {
    const recs: string[] = [];
    let score = 100;

    if (!dto.canonicalUrl) {
      score -= 20;
      addUnique(recs, 'Canonical URL required for GSC indexing');
    }

    if (dto.canonicalUrl) {
      // ok
    }

    if ((dto as any).noIndex === true) {
      score -= 30;
      addUnique(recs, 'Page is set to noindex - GSC will not index it');
    }

    const images = blocks.filter((b: any) => b.type === 'image');
    const oversizedImages = images.filter(
      (b: any) => b.meta?.width && parseInt(b.meta.width) > 1200,
    );
    if (oversizedImages.length > 0) {
      score -= 10;
      addUnique(
        recs,
        `Resize ${oversizedImages.length} oversized image(s) for faster Core Web Vitals`,
      );
    }

    if (dto.customJsonLd) {
      try {
        JSON.parse(
          typeof dto.customJsonLd === 'string'
            ? dto.customJsonLd
            : JSON.stringify(dto.customJsonLd),
        );
      } catch {
        score -= 10;
        addUnique(
          recs,
          'Custom JSON-LD is invalid - fix syntax for GSC rich results',
        );
      }
    }

    return {
      score: Math.max(0, Math.round(score)),
      maxScore: 100,
      passed: score >= 80,
      recommendations: recs,
      details: {
        oversizedImages: oversizedImages.length,
        totalImages: images.length,
      },
    };
  }

  private checkHeadingHierarchy(levels: number[]): string[] {
    const issues: string[] = [];
    if (levels.length === 0) return issues;
    let prev = levels[0];
    if (prev !== 1 && prev !== 2) {
      issues.push('First heading should be H1 or H2');
    }
    for (let i = 1; i < levels.length; i++) {
      const diff = levels[i] - prev;
      if (diff > 1) {
        issues.push(`Skipped from H${prev} to H${levels[i]}`);
      }
      prev = levels[i];
    }
    return issues;
  }

  private extractPrimaryKeyword(text: string): string {
    if (!text) return '';
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w: string) => w.length > 3);
    return words.length > 0 ? words[0] : '';
  }

  private containsCI(haystack: string, needle: string): boolean {
    if (!haystack || !needle) return false;
    return haystack.toLowerCase().includes(needle.toLowerCase());
  }

  private isInstructionalTitle(title: string): boolean {
    return /^(how to|how do|guide|tutorial|steps|ways to|tips for)/i.test(
      title,
    );
  }

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 100);
  }

  private extractTextFromBlocks(blocks: any[]): string {
    return blocks
      .map((b: any) => {
        if (b.type === 'heading' || b.type === 'paragraph') {
          return b.content?.text || '';
        }
        if (b.type === 'image') return b.content?.altText || '';
        return '';
      })
      .join(' ');
  }

  private countEntityMentions(text: string): number {
    const entityPattern = /[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+/g;
    const matches = text.match(entityPattern) || [];
    return matches.length;
  }
}

function metaTitleOr(dto: AnalyzeBlogDto): string {
  return dto.metaTitle || '';
}
