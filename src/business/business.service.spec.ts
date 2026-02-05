import { Test, TestingModule } from '@nestjs/testing';
import { BusinessService } from './business.service';
import { DatabaseService } from '../database/database.service';

describe('BusinessService', () => {
  let service: BusinessService;
  let databaseService: DatabaseService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessService,
        {
          provide: DatabaseService,
          useValue: {
            query: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BusinessService>(BusinessService);
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return an array of businesses', async () => {
      const result = [
        {
          id: '1',
          name: 'Test Business',
          description: 'A test business',
        },
      ];

      (databaseService.query as jest.Mock).mockResolvedValue(result);

      expect(await service.findAll()).toBe(result);
    });
  });

  describe('findOne', () => {
    it('should return a single business', async () => {
      const result = [
        {
          id: '1',
          name: 'Test Business',
          description: 'A test business',
        },
      ];

      (databaseService.query as jest.Mock).mockResolvedValue(result);

      expect(await service.findOne('1')).toEqual({
        ...result[0],
        owner: null,
        services: [],
        staff: [],
        reviews: [],
        balance: 0,
      });
    });

    it('should throw an error if business is not found', async () => {
      (databaseService.query as jest.Mock).mockResolvedValue([]);

      await expect(service.findOne('1')).rejects.toThrow(
        'Business with ID 1 not found',
      );
    });
  });
});
