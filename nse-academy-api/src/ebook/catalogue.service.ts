import { BadRequestException, Injectable, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EbookProduct, Prisma } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SaveEbookDto } from './dto/save-ebook.dto';

const DEXTER_DOWNLOAD_BASE = 'https://dexter-api.vitaldigitalmedia.net/api/external/download';
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
const LINK_TTL_SECONDS = 60 * 60;

export interface FileLink {
  success: true;
  product_name: string;
  file_name: string;
  download_url: string;
  expires_in: string;
}

export interface CourseLesson {
  documentId: string;
  title: string;
  membersBody: string | null;
  courseDocumentId: string | null;
  isAddon?: boolean;
  isPremium?: boolean;
  tier?: string | null;
}

/** On sale: switched on, and there is a file to hand over (ours, or Dexter's while it has not been moved). */
export function isSellable(p: Pick<EbookProduct, 'active' | 'fileName' | 'dexterProductId'>): boolean {
  return p.active && Boolean(p.fileName || p.dexterProductId);
}

@Injectable()
export class CatalogueService {
  private readonly logger = new Logger(CatalogueService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  find(id: string) {
    return this.prisma.ebookProduct.findUnique({ where: { id } });
  }

  findByCourse(courseDocumentId: string) {
    return this.prisma.ebookProduct.findUnique({ where: { courseDocumentId } });
  }

  all() {
    return this.prisma.ebookProduct.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  /** The shop window, in the shape the website already reads. */
  async storefront() {
    const products = (await this.all()).filter(isSellable).map((p) => ({
      id: p.id,
      name: p.title,
      slug: p.id,
      category: p.courseDocumentId ? 'Course + ebook' : 'Ebook',
      price: p.priceKes,
      compare_at_price: p.compareAtPriceKes,
      currency: 'KES',
      thumbnail: p.coverUrl,
      in_stock: true,
      is_digital: true,
      description: p.description,
      status: 'active',
      course_id: p.courseDocumentId,
      play_product_id: p.playProductId,
      included_in: [
        ...(p.includedInIntermediary ? ['intermediary'] : []),
        ...(p.includedInPremium ? ['premium'] : []),
      ],
    }));
    return { products, total: products.length };
  }

  // ---- files ------------------------------------------------------------

  /** A link the buyer's browser can open. Our own copy if we hold one, otherwise Dexter's. */
  async linkFor(productId: string): Promise<FileLink> {
    const product = await this.find(productId);
    if (product?.fileName) {
      const base = (this.config.get<string>('API_PUBLIC_URL') || 'http://localhost:3011').replace(/\/$/, '');
      return {
        success: true,
        product_name: product.title,
        file_name: product.fileName,
        download_url: `${base}/ebook/file/${this.signFileToken(productId)}`,
        expires_in: '1 hour',
      };
    }
    // An id we do not list can only come from an old purchase; Dexter may still have it.
    const dexterId = product ? product.dexterProductId : productId;
    if (!dexterId) throw new InternalServerErrorException('This ebook has no file yet. Please contact support.');
    return this.fetchDexterLink(dexterId);
  }

  async readFile(token: string) {
    const productId = this.readFileToken(token);
    const product = await this.find(productId);
    const file = await this.prisma.ebookFile.findUnique({ where: { productId } });
    if (!product?.fileName || !file) throw new NotFoundException('That file is no longer available.');
    return {
      data: Buffer.from(file.data),
      fileName: product.fileName,
      fileType: product.fileType || 'application/octet-stream',
    };
  }

  async saveFile(productId: string, data: Buffer, originalName: string) {
    const product = await this.find(productId);
    if (!product) throw new NotFoundException('No such ebook.');
    if (!data?.length) throw new BadRequestException('The file is empty.');
    if (data.length > MAX_FILE_BYTES) throw new BadRequestException('The file is larger than 30 MB.');

    // Judge the file by its first bytes, not by its name.
    const isPdf = data.subarray(0, 5).toString('latin1') === '%PDF-';
    const isEpub = data.subarray(0, 2).toString('latin1') === 'PK' && data.subarray(0, 100).includes('application/epub+zip');
    if (!isPdf && !isEpub) throw new BadRequestException('Only PDF and EPUB files can be sold.');

    const ext = isPdf ? '.pdf' : '.epub';
    const stem = (originalName || product.title)
      .split(/[\\/]/)
      .pop()!
      .replace(/\.(pdf|epub)$/i, '')
      .replace(/[^\p{L}\p{N} ._()-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    const fileName = `${stem || 'ebook'}${ext}`;
    await this.prisma.$transaction([
      this.prisma.ebookFile.upsert({
        where: { productId },
        create: { productId, data },
        update: { data },
      }),
      this.prisma.ebookProduct.update({
        where: { id: productId },
        data: { fileName, fileSize: data.length, fileType: isPdf ? 'application/pdf' : 'application/epub+zip' },
      }),
    ]);
    this.logger.log(`Stored ${fileName} (${data.length} bytes) for ${productId}`);
    return { fileName, fileSize: data.length };
  }

  /** Copy the file Dexter holds for a product into our own storage. */
  async importFromDexter(productId: string, dexterProductId?: string) {
    const product = await this.find(productId);
    if (!product) throw new NotFoundException('No such ebook.');
    const dexterId = dexterProductId || product.dexterProductId;
    if (!dexterId) throw new BadRequestException('Give the Dexter product ID to copy the file from.');

    const link = await this.fetchDexterLink(dexterId);
    const res = await fetch(link.download_url, { signal: AbortSignal.timeout(45000) });
    if (!res.ok) throw new InternalServerErrorException(`Dexter's file could not be fetched (${res.status}).`);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_FILE_BYTES) {
      throw new BadRequestException('The file is larger than 30 MB.');
    }
    const saved = await this.saveFile(productId, Buffer.from(await res.arrayBuffer()), link.file_name);
    await this.prisma.ebookProduct.update({ where: { id: productId }, data: { dexterProductId: dexterId } });
    return saved;
  }

  private async fetchDexterLink(dexterId: string): Promise<FileLink> {
    const key = this.config.get<string>('DEXTER_API_KEY');
    if (!key) {
      this.logger.error('DEXTER_API_KEY is not configured');
      throw new InternalServerErrorException('Download not configured');
    }
    const response = await fetch(`${DEXTER_DOWNLOAD_BASE}/${encodeURIComponent(dexterId)}`, {
      headers: { 'X-Access-Key': key },
    });
    if (!response.ok) {
      this.logger.error(`Dexter API error: ${response.status} ${response.statusText}`);
      throw new InternalServerErrorException('Failed to retrieve file from storage');
    }
    return (await response.json()) as FileLink;
  }

  // ---- signatures -------------------------------------------------------

  private hmac(purpose: string, value: string): string {
    const secret = this.config.get<string>('JWT_SECRET');
    if (!secret) throw new InternalServerErrorException('JWT_SECRET is not configured');
    return createHmac('sha256', secret).update(`${purpose}:${value}`).digest('base64url');
  }

  private matches(a: string, b: string): boolean {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
  }

  signFileToken(productId: string, now = Date.now()): string {
    const body = Buffer.from(JSON.stringify({ p: productId, e: Math.floor(now / 1000) + LINK_TTL_SECONDS })).toString('base64url');
    return `${body}.${this.hmac('ebook-file', body)}`;
  }

  readFileToken(token: string, now = Date.now()): string {
    const [body, sig] = String(token).split('.');
    const expired = () => new NotFoundException('This download link has expired. Start the download again.');
    if (!body || !sig || !this.matches(sig, this.hmac('ebook-file', body))) throw expired();
    const { p, e } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { p: string; e: number };
    if (e < now / 1000) throw expired();
    return p;
  }

  /** The price we quoted when checkout started, so a later price change cannot strand a payment in progress. */
  signPrice(productId: string, priceKes: number, email: string): string {
    return this.hmac('ebook-price', `${productId}:${priceKes}:${email}`);
  }

  isOurPrice(signature: string | undefined, productId: string, priceKes: number, email: string): boolean {
    return Boolean(signature) && this.matches(String(signature), this.signPrice(productId, priceKes, email));
  }

  // ---- admin ------------------------------------------------------------

  async adminList() {
    const [products, sales] = await Promise.all([
      this.all(),
      this.prisma.ebookPurchase.groupBy({ by: ['productId'], _count: { _all: true }, _sum: { amountKes: true } }),
    ]);
    return products.map((p) => {
      const s = sales.find((x) => x.productId === p.id);
      return { ...p, onSale: isSellable(p), sold: s?._count._all ?? 0, revenueKes: s?._sum.amountKes ?? 0 };
    });
  }

  async create(dto: SaveEbookDto) {
    if (!dto.title?.trim() || !dto.priceKes) throw new BadRequestException('A title and a price are required.');
    // A new book has no file yet, so it cannot go on sale unless Dexter can supply one.
    if (dto.active && !dto.dexterProductId) {
      throw new BadRequestException('Save it first, upload the file, then put it on sale.');
    }
    return this.write(() =>
      this.prisma.ebookProduct.create({
        data: { ...dto, id: randomUUID(), title: dto.title!.trim(), priceKes: dto.priceKes! },
      }),
    );
  }

  async update(id: string, dto: SaveEbookDto) {
    const current = await this.find(id);
    if (!current) throw new NotFoundException('No such ebook.');
    const next = { ...current, ...dto };
    if (dto.active && !isSellable(next)) throw new BadRequestException('Upload the file before putting it on sale.');
    if (dto.title !== undefined && !dto.title?.trim()) throw new BadRequestException('A title is required.');
    if (dto.priceKes === null) throw new BadRequestException('A price is required.');
    return this.write(() =>
      this.prisma.ebookProduct.update({ where: { id }, data: dto as Prisma.EbookProductUpdateInput }),
    );
  }

  private async write<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new BadRequestException(
          String(err.meta?.target ?? '').includes('playProductId')
            ? 'That Google Play product ID already belongs to another ebook.'
            : 'That course already belongs to another ebook.',
        );
      }
      throw err;
    }
  }

  // ---- CMS --------------------------------------------------------------

  private async cms<T>(path: string): Promise<T | null> {
    const base = (this.config.get<string>('CMS_URL') || 'http://localhost:1337').replace(/\/$/, '');
    const token = this.config.get<string>('CMS_API_TOKEN');
    const res = await fetch(`${base}/api/${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      this.logger.error(`CMS ${path.split('?')[0]} answered ${res.status}`);
      throw new InternalServerErrorException('The course content could not be loaded.');
    }
    return (await res.json()) as T;
  }

  /** The add-on courses an ebook can be attached to. */
  async addonCourses() {
    const json = await this.cms<{ data: Array<{ documentId: string; title: string }> }>(
      'courses?addons=include&filters[is_addon][$eq]=true&fields[0]=title&pagination[pageSize]=100',
    );
    return (json?.data ?? []).map((c) => ({ documentId: c.documentId, title: c.title }));
  }

  /** A lesson's members-only text. The CMS gives it only to a request carrying our API token. */
  async courseLesson(documentId: string): Promise<CourseLesson | null> {
    const json = await this.cms<{ data: CourseLesson }>(`lessons/members/${encodeURIComponent(documentId)}`);
    return json?.data ?? null;
  }
}
