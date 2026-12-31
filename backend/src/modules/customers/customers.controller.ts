import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  CreateCustomerLocationDto,
  QueryCustomersDto,
  UpdateCustomerDto,
  UpdateCustomerLocationDto,
} from './dto/customers.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  async listCustomers(@Query() query: QueryCustomersDto) {
    return this.customersService.listCustomers(query);
  }

  @Post()
  async createCustomer(@Body() dto: CreateCustomerDto) {
    return this.customersService.createCustomer(dto);
  }

  @Patch(':id')
  async updateCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.updateCustomer(id, dto);
  }

  @Get(':id/products')
  async getCustomerProducts(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.getCustomerProducts(id);
  }

  @Put(':id/products')
  async saveCustomerProducts(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { productIds?: number[] },
  ) {
    return this.customersService.saveCustomerProducts(id, body?.productIds ?? []);
  }

  @Get(':id/purchased-products')
  async getCustomerPurchasedProductIds(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.getCustomerPurchasedProductIds(id);
  }

  @Post(':customerId/locations')
  async addLocation(
    @Param('customerId', ParseIntPipe) customerId: number,
    @Body() dto: CreateCustomerLocationDto,
  ) {
    return this.customersService.addCustomerLocation(customerId, dto);
  }

  @Post('locations/sync-customers')
  async syncOrdersAndDebtCustomers() {
    return this.customersService.syncOrdersAndDebtCustomersByLocations();
  }

  @Patch('locations/:locationId')
  async updateLocation(
    @Param('locationId', ParseIntPipe) locationId: number,
    @Body() dto: UpdateCustomerLocationDto,
  ) {
    return this.customersService.updateCustomerLocation(locationId, dto);
  }

  @Get('regions')
  async listRegions() {
    return this.customersService.listRegions();
  }

  @Post('regions')
  async createRegion(
    @Body()
    body: {
      code: string;
      name: string;
      description?: string;
      note?: string;
    },
  ) {
    return this.customersService.createRegion(body);
  }

  @Patch('regions/:id')
  async updateRegion(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      code?: string;
      name?: string;
      description?: string;
      note?: string;
      isHidden?: boolean;
    },
  ) {
    return this.customersService.updateRegion(id, body);
  }

  @Get('region-prices')
  async listAllRegionPrices() {
    return this.customersService.listAllRegionPrices();
  }

  @Get('regions/:id/prices')
  async getRegionPriceTable(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.getRegionPriceTable(id);
  }

  @Post('regions/:id/prices')
  async saveRegionPriceTable(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      items: Array<{
        productId: number;
        unitPrice: number | string | null;
      }>;
    },
  ) {
    return this.customersService.saveRegionPriceTable(id, body?.items ?? []);
  }

  @Get('shippers')
  async listShippers() {
    return this.customersService.listShippers();
  }

  @Post('shippers')
  async createShipper(
    @Body()
    body: {
      code: string;
      name: string;
      phone?: string;
      vehicleType?: string;
      feeType?: string;
      unitFee?: number;
      note?: string;
    },
  ) {
    return this.customersService.createShipper(body);
  }

  @Patch('shippers/:id')
  async updateShipper(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      code?: string;
      name?: string;
      phone?: string;
      vehicleType?: string;
      feeType?: string;
      unitFee?: number;
      note?: string;
      isHidden?: boolean;
    },
  ) {
    return this.customersService.updateShipper(id, body);
  }
}

