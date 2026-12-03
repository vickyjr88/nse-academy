import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsPositive } from 'class-validator';

export class UpdateAlertDto {
  @ApiPropertyOptional({ example: 19.5 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  targetPrice?: number;

  @ApiPropertyOptional({ example: 'BELOW', enum: ['ABOVE', 'BELOW'] })
  @IsOptional()
  @IsIn(['ABOVE', 'BELOW'])
  direction?: 'ABOVE' | 'BELOW';
}
