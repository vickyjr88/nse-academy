import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class BroadcastDraftDto {
  @ApiProperty({ example: 'Download the app (all members)' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'Take NSE Academy with you' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject: string;

  @ApiProperty({ example: '<p>We just shipped the app...</p>' })
  @IsString()
  @MinLength(10)
  @MaxLength(200_000)
  htmlContent: string;

  @ApiPropertyOptional({ enum: ['free', 'intermediary', 'premium'], description: 'Restrict to one tier. Omit for everyone.' })
  @IsOptional()
  @IsIn(['free', 'intermediary', 'premium'])
  tier?: 'free' | 'intermediary' | 'premium';

  @ApiPropertyOptional({ description: 'Restrict to users with this tag.' })
  @IsOptional()
  @IsString()
  tagId?: string;
}
