const express = require('express');
const TeacherSubjectAssignment = require('../models/TeacherSubjectAssignment');
const Question = require('../models/Question');
const PaperBatch = require('../models/PaperBatch');
const QuestionBankUpload = require('../models/QuestionBankUpload');
const { protect, authorize } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

router.use(protect, authorize('teacher'));

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const teacherId = req.user._id;
    const [assignments, myQuestions, approvedQuestions, pendingQuestions, rejectedQuestions, myBatches, myUploads] =
      await Promise.all([
        TeacherSubjectAssignment.find({ teacherId, status: 'active' }).populate('subjectId', 'name code semester credits').lean(),
        Question.countDocuments({ createdBy: teacherId }),
        Question.countDocuments({ createdBy: teacherId, approvalStatus: 'Approved' }),
        Question.countDocuments({ createdBy: teacherId, approvalStatus: 'Pending' }),
        Question.countDocuments({ createdBy: teacherId, approvalStatus: { $in: ['Rejected', 'Needs Revision'] } }),
        PaperBatch.countDocuments({ generatedBy: teacherId }),
        QuestionBankUpload.countDocuments({ teacherId }),
      ]);

    res.json({
      success: true,
      stats: {
        assignedSubjectsCount: assignments.length,
        myQuestions,
        approvedQuestions,
        pendingQuestions,
        rejectedQuestions,
        myBatches,
        myUploads,
      },
      assignedSubjects: assignments.map((a) => ({ assignmentId: a._id, ...a.subjectId })),
    });
  })
);

router.get(
  '/subjects',
  asyncHandler(async (req, res) => {
    const assignments = await TeacherSubjectAssignment.find({
      teacherId: req.user._id,
      status: 'active',
    })
      .populate('subjectId')
      .lean();
    res.json({
      success: true,
      subjects: assignments.filter((a) => a.subjectId).map((a) => ({ assignmentId: a._id, ...a.subjectId })),
    });
  })
);

router.get(
  '/question-bank-summary',
  asyncHandler(async (req, res) => {
    const teacherId = req.user._id;
    const deptId = req.user.departmentId;

    const assignments = await TeacherSubjectAssignment.find({
      teacherId,
      departmentId: deptId,
      status: 'active',
    })
      .populate('subjectId', 'name code semester courseProgram subjectType credits status')
      .lean();

    const activeSubjects = assignments
      .map((a) => a.subjectId)
      .filter((s) => s && s.status !== 'archived');

    const subjectIds = activeSubjects.map((s) => s._id);

    const agg = subjectIds.length
      ? await Question.aggregate([
          {
            $match: {
              departmentId: deptId,
              subjectId: { $in: subjectIds },
              $or: [{ createdBy: teacherId }, { approvalStatus: 'Approved' }],
            },
          },
          {
            $group: {
              _id: '$subjectId',
              total: { $sum: 1 },
              approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Approved'] }, 1, 0] } },
              pending: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Pending'] }, 1, 0] } },
              needsRevision: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Needs Revision'] }, 1, 0] } },
              rejected: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'Rejected'] }, 1, 0] } },
            },
          },
        ])
      : [];

    const statsMap = new Map(agg.map((item) => [String(item._id), item]));

    const subjects = activeSubjects.map((s) => {
      const st = statsMap.get(String(s._id)) || {};
      return {
        ...s,
        stats: {
          total: st.total || 0,
          approved: st.approved || 0,
          pending: st.pending || 0,
          needsRevision: st.needsRevision || 0,
          rejected: st.rejected || 0,
        },
      };
    });

    res.json({ success: true, subjects });
  })
);

module.exports = router;
