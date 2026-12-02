export interface CreateCollegeDTO {
  code: string;
  name: string;
  location?: string;
  contactEmail?: string;
  isPrimary?: boolean;
  totalBlocks?: number;
  totalStudents?: number;
}

export interface UpdateCollegeDTO {
  name?: string;
  location?: string;
  contactEmail?: string;
  status?: string;
  isPrimary?: boolean;
  totalBlocks?: number;
  totalStudents?: number;
}

const DEFAULT_COLLEGE = {
  id: 'default-acm-01',
  code: 'ACM-01',
  name: 'Alliance College of Management',
  location: 'Main Campus',
  contactEmail: 'contact@alliance.edu.in',
  status: 'ACTIVE',
  isPrimary: true,
  totalBlocks: 4,
  totalStudents: 1200,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

export class CollegeService {
  public async getColleges() {
    return [DEFAULT_COLLEGE];
  }

  public async getCollegeById(id: string) {
    if (id === DEFAULT_COLLEGE.id || id === DEFAULT_COLLEGE.code) {
      return DEFAULT_COLLEGE;
    }
    throw new Error(`College with ID '${id}' not found.`);
  }

  public async createCollege(_data: CreateCollegeDTO) {
    throw new Error('Multi-college creation is disabled in single-tenant database mode.');
  }

  public async updateCollege(_id: string, _data: UpdateCollegeDTO) {
    throw new Error('Multi-college updates are disabled in single-tenant database mode.');
  }
}

export const collegeService = new CollegeService();
