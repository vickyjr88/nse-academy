import { IsBoolean, IsInt, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

/** Used to create and to change a book. A field left out is left alone; `null` clears an optional one. */
export class SaveEbookDto {
  @IsOptional() @IsString() @MaxLength(200)
  title?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  description?: string;

  @IsOptional() @IsInt() @Min(1) @Max(1_000_000)
  priceKes?: number;

  @ValidateIf((_, v) => v !== undefined && v !== null) @IsInt() @Min(1) @Max(1_000_000)
  compareAtPriceKes?: number | null;

  @ValidateIf((_, v) => v !== undefined && v !== null) @IsUrl({ protocols: ['https'], require_protocol: true })
  coverUrl?: string | null;

  @ValidateIf((_, v) => v !== undefined && v !== null) @IsString() @MaxLength(64)
  courseDocumentId?: string | null;

  @ValidateIf((_, v) => v !== undefined && v !== null) @IsUUID()
  dexterProductId?: string | null;

  /** Play Console allows lower-case letters, digits, underscores and full stops, starting with a letter or digit. */
  @ValidateIf((_, v) => v !== undefined && v !== null) @IsString() @Matches(/^[a-z0-9][a-z0-9_.]{0,99}$/, { message: 'A Google Play product ID uses lower-case letters, numbers, _ and . only.' })
  playProductId?: string | null;

  @IsOptional() @IsBoolean()
  includedInIntermediary?: boolean;

  @IsOptional() @IsBoolean()
  includedInPremium?: boolean;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsInt()
  sortOrder?: number;
}

export class ImportEbookFileDto {
  @IsOptional() @IsUUID()
  dexterProductId?: string;
}
