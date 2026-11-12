import { IsString, IsOptional, IsArray } from 'class-validator';

export class BlockMeta {
  @IsOptional()
  fontSize?: string;

  @IsOptional()
  fontFamily?: string;

  @IsOptional()
  color?: string;

  @IsOptional()
  alignment?: 'left' | 'center' | 'right' | 'justify';

  @IsOptional()
  spacing?: number;

  @IsOptional()
  width?: string;
}

export class AnalyzeBlogDto {
  @IsArray()
  @IsOptional()
  blocks?: Array<{
    type: string;
    order?: number;
    content?: any;
    meta?: BlockMeta;
  }>;

  @IsOptional()
  @IsString()
  metaTitle?: string;

  @IsOptional()
  @IsString()
  metaDescription?: string;

  @IsOptional()
  @IsString()
  ogTitle?: string;

  @IsOptional()
  @IsString()
  ogDescription?: string;

  @IsOptional()
  @IsString()
  ogImage?: string;

  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  customJsonLd?: string;

  @IsOptional()
  @IsString()
  author?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  noIndex?: boolean;

  @IsOptional()
  seoMeta?: any;

  @IsArray()
  @IsOptional()
  categories?: string[];

  @IsArray()
  @IsOptional()
  tags?: string[];
}
