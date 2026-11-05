import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
} from 'class-validator';

/** One line-item in an App Conversion `contents` array. */
export class AppConversionContent {
  @IsOptional()
  @IsString()
  content_id?: string;

  @IsOptional()
  @IsString()
  content_type?: string;

  @IsOptional()
  @IsNumber()
  num_items?: number;
}

/**
 * App Conversion API event (ads-api.x.com measurement/app_conversions).
 *
 * The mobile app never talks to X directly and never holds the access token;
 * it posts here and this backend relays to X using X_APP_CONVERSION_TOKEN.
 * The raw (unhashed) `device_id` — IDFA on iOS — is the one identifier that
 * must arrive from the device; emails/phones are hashed SERVER-side from the
 * optional `userId`, and ip_address + user_agent are captured from the request.
 */
export class AppConversionDto {
  /**
   * X event_name. Defaults to INSTALL. Valid examples: INSTALL, SIGNUP,
   * PURCHASE, ADD_TO_CART, VIEW_CONTENT, etc. (Confirm the exact set in Ads
   * Manager — the backend forwards whatever name you send.)
   */
  @IsOptional()
  @IsString()
  event_name?: string;

  /** Optional raw device advertising ID (IDFA / Android AAID). Unhashed. */
  @IsOptional()
  @IsString()
  device_id?: string;

  /** Known user — the backend resolves + SHA-256 hashes its email/phone. */
  @IsOptional()
  @IsString()
  userId?: string;

  /** Provide a raw email directly (server normalizes + hashes). */
  @IsOptional()
  @IsString()
  email?: string;

  /** Provide a raw phone directly (server formats E.164 + hashes). */
  @IsOptional()
  @IsString()
  phone_number?: string;

  /** iOS 14.5+ ATT: true when the user limited ad tracking (ATT denied). */
  @IsOptional()
  @IsBoolean()
  limit_ad_tracking?: boolean;

  /** Unix ms. Defaults to now when omitted. */
  @IsOptional()
  @IsNumber()
  conversion_timestamp?: number;

  @IsOptional()
  @IsNumber()
  value?: number;

  @IsOptional()
  @IsString()
  price_currency?: string;

  @IsOptional()
  @IsNumber()
  number_items?: number;

  @IsOptional()
  @IsArray()
  contents?: AppConversionContent[];

  /** Overrides the default App Store id (6754828178) when needed. */
  @IsOptional()
  @IsString()
  app_id?: string;

  /** OS of the event source. Defaults to IOS. */
  @IsOptional()
  @IsString()
  os_type?: string;
}
