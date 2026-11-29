import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BlockMetaDto {
  @IsOptional()
  @IsString()
  fontSize?: string;

  @IsOptional()
  @IsString()
  fontFamily?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  alignment?: 'left' | 'center' | 'right' | 'justify';

  @IsOptional()
  spacing?: number;

  @IsOptional()
  @IsString()
  width?: string;
}

export class BlogBlockDto {
  @IsString()
  id: string;

  @IsString()
  type: string;

  @IsOptional()
  order?: number;

  @IsObject()
  content: Record<string, any>;

  @IsOptional()
  @IsObject()
  meta?: BlockMetaDto;
}

export class BlogSeoMetaDto {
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
  twitterCard?: string;

  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @IsOptional()
  noIndex?: boolean;

  @IsOptional()
  noFollow?: boolean;

  @IsOptional()
  @IsString()
  schemaType?: string;

  @IsOptional()
  @IsObject()
  customJsonLd?: Record<string, any>;
}

export class BlogDesignDto {
  @IsOptional()
  @IsString()
  template?:
    | 'single-column'
    | 'two-column'
    | 'grid'
    | 'magazine'
    | 'full-width';

  @IsOptional()
  @IsString()
  fontFamily?: string;

  @IsOptional()
  @IsString()
  fontSize?: string;

  @IsOptional()
  @IsString()
  colorScheme?: string;

  @IsOptional()
  columnCount?: number;

  @IsOptional()
  @IsString()
  customCss?: string;
}

export class UpdateBlogDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsString()
  image?: string;

  @IsOptional()
  @IsString()
  author?: string;

  @IsOptional()
  @IsEnum(['draft', 'published', 'archived'])
  status?: string;

  @IsOptional()
  @IsString()
  publishedAt?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BlogBlockDto)
  blocks?: BlogBlockDto[];

  @IsOptional()
  @IsObject()
  seoMeta?: BlogSeoMetaDto;

  @IsOptional()
  @IsObject()
  design?: BlogDesignDto;

  @IsOptional()
  @IsArray()
  categories?: string[];

  @IsOptional()
  @IsArray()
  tags?: string[];
}
