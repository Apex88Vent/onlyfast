
import React from 'react';
import TestingAccountAccess from '@/components/TestingAccountAccess';
import AppLayout from '@/components/AppLayout';

const Index: React.FC<React.PropsWithChildren<{ signInAfterSignOut?: boolean }>> = ({ signInAfterSignOut, children }) => {
  return (
    <AppLayout signInAfterSignOut={signInAfterSignOut} accountNotice={<TestingAccountAccess />}>{children}</AppLayout>
  );
};

export default Index;
