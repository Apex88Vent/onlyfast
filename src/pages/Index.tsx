
import React from 'react';
import AppLayout from '@/components/AppLayout';

const Index: React.FC<{ signInAfterSignOut?: boolean }> = ({ signInAfterSignOut }) => {
  return (
    <AppLayout signInAfterSignOut={signInAfterSignOut} />
  );
};

export default Index;
