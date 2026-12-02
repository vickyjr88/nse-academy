import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WatchlistService } from './watchlist.service';

type Req_ = { user: { id: string } };

/** Free for every signed-in member: following stocks is what makes the evening digest about them. */
@ApiTags('watchlist')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('watchlist')
export class WatchlistController {
  constructor(private watchlist: WatchlistService) {}

  @Get()
  @ApiOperation({ summary: 'The stocks I follow, with their latest price' })
  list(@Req() req: Req_) {
    return this.watchlist.list(req.user.id);
  }

  // Declared before ':ticker' so "suggestions" is not taken for a stock code.
  @Get('suggestions')
  @ApiOperation({ summary: 'The most traded stocks, to offer a new member something to follow' })
  suggestions() {
    return this.watchlist.suggestions();
  }

  @Post()
  @ApiOperation({ summary: 'Follow several stocks at once. Body: { tickers: string[] }' })
  followMany(@Req() req: Req_, @Body() body: { tickers?: unknown }) {
    return this.watchlist.followMany(req.user.id, body?.tickers);
  }

  @Put(':ticker')
  @ApiOperation({ summary: 'Follow one stock' })
  follow(@Req() req: Req_, @Param('ticker') ticker: string) {
    return this.watchlist.follow(req.user.id, ticker);
  }

  @Delete(':ticker')
  @ApiOperation({ summary: 'Stop following one stock' })
  unfollow(@Req() req: Req_, @Param('ticker') ticker: string) {
    return this.watchlist.unfollow(req.user.id, ticker);
  }
}
