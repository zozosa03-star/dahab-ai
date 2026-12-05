import test from 'node:test';
import assert from 'node:assert/strict';
import { filterProjects, normalizeProjectSearch } from './project-search.js';

test('normalizes Arabic hamza forms and diacritics', () => {
  assert.equal(normalizeProjectSearch('إِدارةُ المَشاريع'), 'ادارة المشاريع');
});

test('filters by project title and description', () => {
  const projects = [
    { id: '1', title: 'دهب AI', description: 'منصة الذكاء الاصطناعي' },
    { id: '2', title: 'متجر إلكتروني', description: 'إدارة المنتجات' }
  ];
  assert.deepEqual(filterProjects(projects, 'الذكاء'), [projects[0]]);
  assert.deepEqual(filterProjects(projects, 'الكتروني'), [projects[1]]);
});

test('returns all projects for an empty query and safely handles invalid input', () => {
  const projects = [{ id: '1', title: 'مشروع' }];
  assert.deepEqual(filterProjects(projects, '  '), projects);
  assert.deepEqual(filterProjects(null, 'مشروع'), []);
  assert.deepEqual(filterProjects(projects, 'غير موجود'), []);
});
